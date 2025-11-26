# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe import _
from frappe.utils import flt, today, now_datetime, getdate

class GuestBill(Document):
    def validate(self):
        """Validate the guest bill before saving"""
        self.calculate_totals()
        self.update_payment_status()
        self.validate_items()
    
    def on_submit(self):
        """Actions to perform when bill is submitted"""
        self.update_reservation_balance()
    
    def on_cancel(self):
        """Actions to perform when bill is cancelled"""
        self.update_reservation_balance(reverse=True)
    
    def validate_items(self):
        """Validate items in the bill"""
        for item in self.items:
            if item.status == "Active":
                if not item.rate or item.rate <= 0:
                    frappe.throw(_("Row {0}: Rate must be greater than zero").format(item.idx))
                
                if not item.qty or item.qty <= 0:
                    frappe.throw(_("Row {0}: Quantity must be greater than zero").format(item.idx))
                
                # Calculate amount
                item.amount = flt(item.rate) * flt(item.qty)
    
    def calculate_totals(self):
        """Calculate total amount from active items and payments"""
        total_charges = 0
        total_payments = 0
        
        # Calculate total from active items only
        for item in self.items:
            if item.status == "Active":
                item.amount = flt(item.rate) * flt(item.qty)
                total_charges += flt(item.amount)
        
        # Calculate total payments from payments table
        for payment in self.table_cpim:
            total_payments += flt(payment.amount)
        
        self.total_amount = flt(total_charges)
        self.total_payments = flt(total_payments)  # Add this field
        self.outstanding_amount = max(0, flt(total_charges) - flt(total_payments))
    
    def update_payment_status(self):
        """Update payment status based on outstanding amount"""
        outstanding = flt(self.outstanding_amount)
        total = flt(self.total_amount)
        
        if outstanding <= 0 and total > 0:
            self.status = "Paid"
            self.payment_status = "Paid"
        elif outstanding >= total:
            self.status = "Due"
            self.payment_status = "Unpaid"
        else:
            self.status = "Partially Paid"
            self.payment_status = "Partially Paid"
    
    
    def update_reservation_balance(self, reverse=False):
        """Enhanced update function that also syncs with Group Reservation and refreshes the form"""
        if not self.confirmation_no:
            return
            
        try:
            # Calculate total charges from all bills for this reservation
            total_charges = frappe.db.sql("""
                SELECT COALESCE(SUM(total_amount), 0) as total
                FROM `tabGuest Bill` 
                WHERE confirmation_no = %s 
                AND docstatus = 1
                AND status != 'Cancelled'
            """, (self.confirmation_no,))[0][0] or 0
            
            # Calculate total payments from all bills for this reservation
            total_payments = frappe.db.sql("""
                SELECT COALESCE(SUM(gb_payments.amount), 0) as total
                FROM `tabGuest Bill` gb
                INNER JOIN `tabGuest Bill Payments` gb_payments ON gb.name = gb_payments.parent
                WHERE gb.confirmation_no = %s 
                AND gb.docstatus = 1
                AND gb.status != 'Cancelled'
            """, (self.confirmation_no,))[0][0] or 0
            
            if reverse:
                total_charges -= flt(self.total_amount)
            
            balance = flt(total_charges) - flt(total_payments)
            
            # Get the Room Reservation document and update it properly
            if frappe.db.exists("Room Reservation", self.confirmation_no):
                reservation_doc = frappe.get_doc("Room Reservation", self.confirmation_no)
                
                # Update the fields using db_set (this saves to database and updates the document)
                reservation_doc.db_set('debit', total_charges, update_modified=True)
                reservation_doc.db_set('credit', total_payments, update_modified=True)
                reservation_doc.db_set('balance', balance, update_modified=True)
                reservation_doc.db_set('total_amount', balance, update_modified=True)
                reservation_doc.db_set('last_updated', now_datetime(), update_modified=True)
                
                # Force reload the reservation document to ensure it's updated
                reservation_doc.reload()
                
                # Trigger sync to Group Reservation
                self.sync_to_group_reservation_via_room_reservation()
            
            # Commit the changes immediately
            frappe.db.commit()
            
            frappe.logger().info(f"Updated reservation {self.confirmation_no}: Debit={total_charges}, Credit={total_payments}, Balance={balance}")
            
            return {
                "success": True,
                "debit": total_charges,
                "credit": total_payments,
                "balance": balance
            }
            
        except Exception as e:
            frappe.logger().error(f"Error updating reservation balance for {self.confirmation_no}: {str(e)}")
            return {
                "success": False,
                "error": str(e)
            }

    def sync_to_group_reservation_via_room_reservation(self):
        """Sync changes to Group Reservation through Room Reservation"""
        try:
            # Get the room reservation
            reservation = frappe.get_doc("Room Reservation", self.confirmation_no)
            
            # Trigger sync to group reservation
            if hasattr(reservation, 'sync_amount_to_group_reservation'):
                reservation.sync_amount_to_group_reservation()
            
        except Exception as e:
            frappe.logger().error(f"Error syncing to Group Reservation via Room Reservation: {str(e)}")

    @frappe.whitelist()
    def add_charges(self, item_code, rate, qty=1, posting_date=None, description=None):
        """Add new charges to the bill and update reservation immediately"""
        
        if not posting_date:
            posting_date = today()
        
        # Validate item exists
        if not frappe.db.exists("Item", item_code):
            frappe.throw(_("Item {0} does not exist").format(item_code))
        
        # For submitted documents, we need to use special methods
        if self.docstatus == 1:
            # Add item using raw SQL to bypass validation
            item_doc = frappe.new_doc("Guest Bill Items")
            item_doc.update({
                "item": item_code,
                "rate": flt(rate),
                "qty": flt(qty),
                "amount": flt(rate) * flt(qty),
                "posting_date": posting_date,
                "description": description,
                "status": "Active",
                "parent": self.name,
                "parenttype": "Guest Bill",
                "parentfield": "items",
                "idx": len(self.items) + 1
            })
            item_doc.insert(ignore_permissions=True)
            
            # Reload the document to get updated items
            self.reload()
            
            # Recalculate totals
            self.calculate_totals()
            
            # Update the main document fields using db_set
            self.db_set('total_amount', self.total_amount, update_modified=True)
            self.db_set('total_payments', self.total_payments, update_modified=True)
            self.db_set('outstanding_amount', self.outstanding_amount, update_modified=True)
            self.db_set('status', self.status, update_modified=True)
            self.db_set('payment_status', self.payment_status, update_modified=True)
            
        else:
            # For draft documents, use normal method
            new_item = self.append("items", {
                "item": item_code,
                "rate": flt(rate),
                "qty": flt(qty),
                "amount": flt(rate) * flt(qty),
                "posting_date": posting_date,
                "description": description,
                "status": "Active"
            })
            
            # Recalculate and save
            self.calculate_totals()
            self.save()
        
        # Update reservation balance immediately and get the result
        update_result = self.update_reservation_balance()
        
        # Commit the transaction
        frappe.db.commit()
        
        # Return comprehensive result
        return {
            "success": True,
            "message": f"Charge {item_code} added successfully",
            "bill_total": self.total_amount,
            "reservation_update": update_result
        }

    @frappe.whitelist()
    def add_payment(self, amount, mode_of_payment, posting_date=None, reference_no=None, remarks=None):
        """Add new payment to the bill and update reservation immediately"""
        
        if not posting_date:
            posting_date = now_datetime()
        
        # For submitted documents, add payment directly
        if self.docstatus == 1:
            # Create payment record directly
            payment_doc = frappe.new_doc("Guest Bill Payments")
            payment_doc.update({
                "posting_date": posting_date,
                "mode_of_payment": mode_of_payment,
                "amount": flt(amount),
                "reference_no": reference_no,
                "remarks": remarks,
                "parent": self.name,
                "parenttype": "Guest Bill",
                "parentfield": "table_cpim",
                "idx": len(self.table_cpim) + 1
            })
            payment_doc.insert(ignore_permissions=True)
            
            # Reload the document
            self.reload()
            
            # Recalculate totals
            self.calculate_totals()
            
            # Update main document fields
            self.db_set('total_amount', self.total_amount, update_modified=True)
            self.db_set('total_payments', self.total_payments, update_modified=True)
            self.db_set('outstanding_amount', self.outstanding_amount, update_modified=True)
            self.db_set('status', self.status, update_modified=True)
            self.db_set('payment_status', self.payment_status, update_modified=True)
            
        else:
            # For draft documents
            new_payment = self.append("table_cpim", {
                "posting_date": posting_date,
                "mode_of_payment": mode_of_payment,
                "amount": flt(amount),
                "reference_no": reference_no,
                "remarks": remarks
            })
            
            # Recalculate and save
            self.calculate_totals()
            self.save()
        
        # Update reservation balance immediately
        update_result = self.update_reservation_balance()
        
        # Commit the transaction
        frappe.db.commit()
        
        return {
            "success": True,
            "message": f"Payment of {amount} added successfully",
            "bill_total": self.total_amount,
            "outstanding": self.outstanding_amount,
            "reservation_update": update_result
        }
    
    @frappe.whitelist()
    def remove_item(self, item_idx, reason=""):
        """Mark an item as deleted instead of actually removing it"""
        
        item_idx = int(item_idx)
        
        if item_idx < 0 or item_idx >= len(self.items):
            return {
                "success": False,
                "error": "Invalid item index"
            }
        
        item = self.items[item_idx]
        
        # Check if item can be removed
        if item.status == "Moved":
            return {
                "success": False,
                "error": "Cannot remove item that has been moved to another bill"
            }
        
        if item.status == "Deleted":
            return {
                "success": False,
                "error": "Item is already deleted"
            }
        
        # For submitted documents, use db_set to update
        if self.docstatus == 1:
            # Update item directly in database
            frappe.db.set_value("Guest Bill Items", item.name, {
                "status": "Deleted",
                "delete_reason": reason,
                "delete_date": today(),
                "deleted_by": frappe.session.user,
                "description": f"{item.description or ''} [DELETED: {reason}]"
            })
            
            # Reload the document
            self.reload()
            
            # Recalculate totals
            self.calculate_totals()
            
            # Update main document
            frappe.db.set_value("Guest Bill", self.name, {
                "total_amount": self.total_amount,
                "total_payments": self.total_payments,
                "outstanding_amount": self.outstanding_amount,
                "status": self.status,
                "payment_status": self.payment_status
            })
            
        else:
            # For draft documents
            item.status = "Deleted"
            item.delete_reason = reason
            item.delete_date = today()
            item.deleted_by = frappe.session.user
            
            # Update description
            if item.description:
                item.description = f"{item.description} [DELETED: {reason}]"
            else:
                item.description = f"[DELETED: {reason}]"
            
            # Recalculate totals and save
            self.calculate_totals()
            self.save()
        
        # Update reservation balance
        self.update_reservation_balance()
        
        # Commit the transaction
        frappe.db.commit()
        
        return {
            "success": True,
            "message": f"Item {item.item} marked as deleted"
        }
    
    @frappe.whitelist()
    def get_moveable_items(self):
        """Get list of items that can be moved from this bill"""
        
        moveable_items = []
        
        for idx, item in enumerate(self.items):
            if item.status == "Active":
                moveable_items.append({
                    "idx": idx,
                    "item": item.item,
                    "description": item.description,
                    "rate": item.rate,
                    "qty": item.qty,
                    "amount": item.amount,
                    "posting_date": item.posting_date
                })
        
        return moveable_items
    
    @frappe.whitelist()
    def move_items_to_bill(self, target_confirmation_no, item_indices, move_reason):
        """Move specific items to another bill and remove them from current bill"""
        
        # Validate target confirmation number
        if not frappe.db.exists("Room Reservation", target_confirmation_no):
            frappe.throw(_("Room Reservation {0} does not exist").format(target_confirmation_no))
        
        # Get or create target bill
        target_bill = get_or_create_guest_bill(target_confirmation_no)
        target_reservation = frappe.get_doc("Room Reservation", target_confirmation_no)
        
        moved_items = []
        total_moved_amount = 0
        
        # Convert item_indices to list if it's a string
        if isinstance(item_indices, str):
            item_indices = [int(x.strip()) for x in item_indices.split(',') if x.strip()]
        elif isinstance(item_indices, int):
            item_indices = [item_indices]
        
        # Store items to move first (to avoid index changes during removal)
        items_to_move = []
        
        # Collect items to move
        for idx in item_indices:
            if 0 <= idx < len(self.items):
                source_item = self.items[idx]
                
                if source_item.status == "Active":
                    items_to_move.append({
                        "index": idx,
                        "item_data": source_item,
                        "item": source_item.item,
                        "amount": source_item.amount,
                        "description": source_item.description
                    })
        
        # Move items to target bill
        for item_info in items_to_move:
            source_item = item_info["item_data"]
            
            # Create new item in target bill
            new_item_data = {
                "item": source_item.item,
                "rate": source_item.rate,
                "qty": source_item.qty,
                "amount": source_item.amount,
                "posting_date": source_item.posting_date,
                "status": "Active",
                "description": source_item.description or "",
                "moved_from_confirmation_no": self.confirmation_no,
                "moved_from_bill": self.name,
                "move_reason": move_reason
            }
            
            target_bill.append("items", new_item_data)
            
            moved_items.append({
                "item": item_info["item"],
                "amount": item_info["amount"],
                "description": item_info["description"]
            })
            
            total_moved_amount += flt(item_info["amount"])
        
        if moved_items:
            # For submitted documents, use special handling
            if self.docstatus == 1:
                # Remove items from current bill by deleting child records
                sorted_indices = sorted([item["index"] for item in items_to_move], reverse=True)
                for idx in sorted_indices:
                    item_to_delete = self.items[idx]
                    frappe.delete_doc("Guest Bill Items", item_to_delete.name, ignore_permissions=True)
                
                # Reload document to reflect changes
                self.reload()
                
                # Update target bill (also submitted)
                if target_bill.docstatus == 1:
                    # Add items to target bill by creating child records
                    for item_info in items_to_move:
                        source_item = item_info["item_data"]
                        
                        item_doc = frappe.new_doc("Guest Bill Items")
                        item_doc.update({
                            "item": source_item.item,
                            "rate": source_item.rate,
                            "qty": source_item.qty,
                            "amount": source_item.amount,
                            "posting_date": source_item.posting_date,
                            "status": "Active",
                            "description": source_item.description or "",
                            "moved_from_confirmation_no": self.confirmation_no,
                            "moved_from_bill": self.name,
                            "move_reason": move_reason,
                            "parent": target_bill.name,
                            "parenttype": "Guest Bill",
                            "parentfield": "items",
                            "idx": len(target_bill.items) + 1
                        })
                        item_doc.insert(ignore_permissions=True)
                    
                    # Reload target bill
                    target_bill.reload()
                else:
                    # Target bill is draft, use normal append
                    for item_info in items_to_move:
                        source_item = item_info["item_data"]
                        target_bill.append("items", {
                            "item": source_item.item,
                            "rate": source_item.rate,
                            "qty": source_item.qty,
                            "amount": source_item.amount,
                            "posting_date": source_item.posting_date,
                            "status": "Active",
                            "description": source_item.description or "",
                            "moved_from_confirmation_no": self.confirmation_no,
                            "moved_from_bill": self.name,
                            "move_reason": move_reason
                        })
                
                # Recalculate totals for both bills
                self.calculate_totals()
                target_bill.calculate_totals()
                
                # Update both bills using db_set
                frappe.db.set_value("Guest Bill", self.name, {
                    "total_amount": self.total_amount,
                    "total_payments": self.total_payments,
                    "outstanding_amount": self.outstanding_amount,
                    "status": self.status,
                    "payment_status": self.payment_status,
                    "remarks": (self.remarks or "") + f"\n{len(moved_items)} item(s) moved to {target_confirmation_no} on {today()}. Reason: {move_reason}"
                })
                
                frappe.db.set_value("Guest Bill", target_bill.name, {
                    "total_amount": target_bill.total_amount,
                    "total_payments": target_bill.total_payments,
                    "outstanding_amount": target_bill.outstanding_amount,
                    "status": target_bill.status,
                    "payment_status": target_bill.payment_status
                })
                
            else:
                # For draft documents, use normal method
                sorted_indices = sorted([item["index"] for item in items_to_move], reverse=True)
                for idx in sorted_indices:
                    del self.items[idx]
                
                # Reset the items table to ensure proper indexing
                self.items = [item for item in self.items]
                
                # Add items to target bill
                for item_info in items_to_move:
                    source_item = item_info["item_data"]
                    target_bill.append("items", {
                        "item": source_item.item,
                        "rate": source_item.rate,
                        "qty": source_item.qty,
                        "amount": source_item.amount,
                        "posting_date": source_item.posting_date,
                        "status": "Active",
                        "description": source_item.description or "",
                        "moved_from_confirmation_no": self.confirmation_no,
                        "moved_from_bill": self.name,
                        "move_reason": move_reason
                    })
                
                # Save both bills
                target_bill.calculate_totals()
                target_bill.save()
                
                self.calculate_totals()
                self.remarks = (self.remarks or "") + f"\n{len(moved_items)} item(s) moved to {target_confirmation_no} on {today()}. Reason: {move_reason}"
                self.save()
            
            # Update reservation balances for both reservations
            self.update_reservation_balance()
            target_bill.update_reservation_balance()
            
            # Commit the transaction
            frappe.db.commit()
            
            return {
                "success": True,
                "target_bill": target_bill.name,
                "moved_items_count": len(moved_items),
                "total_moved_amount": total_moved_amount,
                "remaining_items": len(self.items),
                "message": f"Successfully moved {len(moved_items)} item(s) to bill {target_bill.name}. Items removed from current bill."
            }
        else:
            return {
                "success": False,
                "error": "No active items found to move"
            }

@frappe.whitelist()
def get_or_create_guest_bill(confirmation_no):
    """Get existing guest bill or create new one for reservation"""
    
    # Check if active bill already exists
    existing_bills = frappe.get_all("Guest Bill", 
                                   filters={
                                       "confirmation_no": confirmation_no, 
                                       "status": ["not in", ["Cancelled", "Moved"]],
                                       "docstatus": ["!=", 2]
                                   },
                                   order_by="creation desc")
    
    if existing_bills:
        return frappe.get_doc("Guest Bill", existing_bills[0].name)
    
    # Create new bill
    return create_guest_bill_from_reservation(confirmation_no)

@frappe.whitelist()
def create_guest_bill_from_reservation(confirmation_no):
    """Create a guest bill from a room reservation"""
    
    # Get reservation details
    reservation = frappe.get_doc("Room Reservation", confirmation_no)
    
    # Create new guest bill
    bill = frappe.new_doc("Guest Bill")
    bill.confirmation_no = confirmation_no
    bill.posting_date = today()
    bill.guest_name = reservation.guest_name
    bill.customer = reservation.customer
    bill.currency = reservation.currency
    bill.room = reservation.room
    bill.room_type = reservation.room_type
    bill.arrival_date = reservation.arrival_date
    bill.departure_date = reservation.departure_date
    
    bill.insert()
    return bill

@frappe.whitelist()
def get_reservation_financial_summary(confirmation_no):
    """Get comprehensive financial summary for a reservation"""
    
    # Get total charges from all bills
    total_charges = frappe.db.sql("""
        SELECT COALESCE(SUM(total_amount), 0) as total
        FROM `tabGuest Bill` 
        WHERE confirmation_no = %s 
        AND docstatus = 1
        AND status != 'Cancelled'
    """, (confirmation_no,))[0][0] or 0
    
    # Get total payments from all bills for this reservation
    total_payments = frappe.db.sql("""
        SELECT COALESCE(SUM(gb_payments.amount), 0) as total
        FROM `tabGuest Bill` gb
        INNER JOIN `tabGuest Bill Payments` gb_payments ON gb.name = gb_payments.parent
        WHERE gb.confirmation_no = %s 
        AND gb.docstatus = 1
        AND gb.status != 'Cancelled'
    """, (confirmation_no,))[0][0] or 0
    
    # Get reservation last updated
    try:
        reservation = frappe.get_doc("Room Reservation", confirmation_no)
        last_updated = reservation.modified
    except:
        last_updated = None
    
    return {
        "total_debit": flt(total_charges),
        "total_credit": flt(total_payments),
        "balance": flt(total_charges) - flt(total_payments),
        "last_updated": last_updated
    }

def update_reservation_balance_from_bill_changes(confirmation_no):
    """Update reservation balance when bill changes occur"""
    
    try:
        if frappe.db.exists("Room Reservation", confirmation_no):
            reservation = frappe.get_doc("Room Reservation", confirmation_no)
            
            # Calculate total charges from all bills
            total_charges = frappe.db.sql("""
                SELECT COALESCE(SUM(total_amount), 0) as total
                FROM `tabGuest Bill` 
                WHERE confirmation_no = %s 
                AND docstatus = 1
                AND status != 'Cancelled'
            """, (confirmation_no,))[0][0] or 0
            
            # Calculate total payments from all bills
            total_payments = frappe.db.sql("""
                SELECT COALESCE(SUM(gb_payments.amount), 0) as total
                FROM `tabGuest Bill` gb
                INNER JOIN `tabGuest Bill Payments` gb_payments ON gb.name = gb_payments.parent
                WHERE gb.confirmation_no = %s 
                AND gb.docstatus = 1
                AND gb.status != 'Cancelled'
            """, (confirmation_no,))[0][0] or 0
            
            # Update reservation fields
            reservation.db_set('debit', flt(total_charges))
            reservation.db_set('credit', flt(total_payments))
            reservation.db_set('balance', flt(total_charges) - flt(total_payments))
            reservation.db_set('last_updated', now_datetime())
            
            # Commit the changes
            frappe.db.commit()
            
    except Exception as e:
        frappe.logger().error(f"Error updating reservation balance: {str(e)}")

# Utility function to get outstanding amount for a specific bill
@frappe.whitelist()
def get_bill_outstanding_amount(bill_name):
    """Get outstanding amount for a specific bill"""
    
    bill = frappe.get_doc("Guest Bill", bill_name)
    
    # Calculate payments for this specific bill
    total_payments = 0
    for payment in bill.table_cpim:
        total_payments += flt(payment.amount)
    
    outstanding = max(0, flt(bill.total_amount) - flt(total_payments))
    return outstanding

@frappe.whitelist()
def get_bill_payment_history(bill_name):
    """Get payment history for a specific bill"""
    
    bill = frappe.get_doc("Guest Bill", bill_name)
    
    payments = []
    for payment in bill.table_cpim:
        payments.append({
            "name": payment.name,
            "posting_date": payment.posting_date,
            "amount": payment.amount,
            "mode_of_payment": payment.mode_of_payment,
            "reference_no": payment.reference_no,
            "remarks": payment.remarks
        })
    
    return payments

# Document event hooks - Add these functions to handle automatic updates
def on_guest_bill_before_save(doc, method):
    """Hook function called before Guest Bill is saved"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        doc.calculate_totals()
        doc.update_payment_status()

def on_guest_bill_save(doc, method):
    """Hook function called when Guest Bill is saved"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no and doc.docstatus == 1:
        # Small delay to ensure all child table updates are complete
        frappe.enqueue(
            'hms.hms.doctype.guest_bill.guest_bill.delayed_reservation_update',
            queue='short',
            timeout=300,
            confirmation_no=doc.confirmation_no
        )

def on_guest_bill_cancel(doc, method):
    """Hook function called when Guest Bill is cancelled"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        doc.update_reservation_balance(reverse=True)

def on_guest_bill_submit(doc, method):
    """Hook function called when Guest Bill is submitted"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        doc.update_reservation_balance()

@frappe.whitelist()
def delayed_reservation_update(confirmation_no):
    """Delayed update for reservation balance to ensure all changes are processed"""
    try:
        update_reservation_balance_for_confirmation(confirmation_no)
    except Exception as e:
        frappe.logger().error(f"Error in delayed reservation update: {str(e)}")

# Utility function to manually refresh all reservation balances
@frappe.whitelist()
def refresh_all_reservation_balances():
    """Manually refresh all reservation balances - useful for data cleanup"""
    
    reservations = frappe.get_all("Room Reservation", 
                                  filters={"docstatus": 1},
                                  fields=["name"])
    
    updated_count = 0
    errors = []
    
    for reservation in reservations:
        try:
            result = update_reservation_balance_for_confirmation(reservation.name)
            if result.get("success"):
                updated_count += 1
            else:
                errors.append(f"{reservation.name}: {result.get('error')}")
        except Exception as e:
            errors.append(f"{reservation.name}: {str(e)}")
    
    return {
        "success": True,
        "updated_count": updated_count,
        "total_reservations": len(reservations),
        "errors": errors
    }

# Debug function to check Room Reservation fields
@frappe.whitelist()
def check_reservation_fields():
    """Check if Room Reservation has the required fields"""
    
    try:
        # Check if Room Reservation doctype exists
        if not frappe.db.exists("DocType", "Room Reservation"):
            return {
                "success": False,
                "error": "Room Reservation DocType does not exist"
            }
        
        # Get Room Reservation meta
        meta = frappe.get_meta("Room Reservation")
        field_names = [field.fieldname for field in meta.fields]
        
        required_fields = ['debit', 'credit', 'balance', 'last_updated']
        missing_fields = [field for field in required_fields if field not in field_names]
        
        # Get a sample reservation to test
        sample_reservation = frappe.db.get_value("Room Reservation", {}, ["name", "debit", "credit", "balance"], as_dict=True)
        
        return {
            "success": True,
            "doctype_exists": True,
            "all_fields": field_names,
            "required_fields": required_fields,
            "missing_fields": missing_fields,
            "sample_reservation": sample_reservation,
            "fields_exist": len(missing_fields) == 0
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

# Test function to manually update a specific reservation
@frappe.whitelist()
def test_update_reservation(confirmation_no):
    """Test updating a specific reservation - for debugging"""
    
    try:
        # Check if reservation exists
        if not frappe.db.exists("Room Reservation", confirmation_no):
            return {
                "success": False,
                "error": f"Room Reservation {confirmation_no} does not exist"
            }
        
        # Get current values
        current = frappe.db.get_value("Room Reservation", confirmation_no, 
                                      ["debit", "credit", "balance"], as_dict=True)
        
        # Update using our function
        result = update_reservation_balance_for_confirmation(confirmation_no)
        
        # Get new values
        updated = frappe.db.get_value("Room Reservation", confirmation_no, 
                                      ["debit", "credit", "balance"], as_dict=True)
        
        return {
            "success": True,
            "confirmation_no": confirmation_no,
            "before_update": current,
            "after_update": updated,
            "update_result": result
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

@frappe.whitelist()
def update_reservation_balance_for_confirmation(confirmation_no):
    """Enhanced standalone function to update reservation balance and sync to group"""
    try:
        # Calculate total charges from all bills
        total_charges = frappe.db.sql("""
            SELECT COALESCE(SUM(total_amount), 0) as total
            FROM `tabGuest Bill` 
            WHERE confirmation_no = %s 
            AND docstatus = 1
            AND status != 'Cancelled'
        """, (confirmation_no,))[0][0] or 0
        
        # Calculate total payments from all bills
        total_payments = frappe.db.sql("""
            SELECT COALESCE(SUM(gb_payments.amount), 0) as total
            FROM `tabGuest Bill` gb
            INNER JOIN `tabGuest Bill Payments` gb_payments ON gb.name = gb_payments.parent
            WHERE gb.confirmation_no = %s 
            AND gb.docstatus = 1
            AND gb.status != 'Cancelled'
        """, (confirmation_no,))[0][0] or 0
        
        balance = flt(total_charges) - flt(total_payments)
        
        # Update Room Reservation
        frappe.db.sql("""
            UPDATE `tabRoom Reservation` 
            SET debit = %s, credit = %s, balance = %s, total_amount = %s, last_updated = %s
            WHERE name = %s
        """, (total_charges, total_payments, balance, balance, now_datetime(), confirmation_no))
        
        frappe.db.commit()
        
        # Sync to Group Reservation if applicable
        sync_reservation_to_group_reservation(confirmation_no)
        
        return {
            "success": True,
            "debit": total_charges,
            "credit": total_payments,
            "balance": balance,
            "confirmation_no": confirmation_no
        }
        
    except Exception as e:
        frappe.logger().error(f"Error updating reservation balance: {str(e)}")
        return {
            "success": False,
            "error": str(e)
        }
@frappe.whitelist()
def sync_reservation_to_group_reservation(confirmation_no):
    """Sync Room Reservation changes to Group Reservation"""
    try:
        # Get room reservation
        reservation = frappe.db.get_value("Room Reservation", confirmation_no, 
            ["source_reference", "room", "arrival_date", "departure_date", "room_rate", "total_amount", "balance"], 
            as_dict=True)
        
        if not reservation or not reservation.source_reference:
            return {"success": True, "message": "No Group Reservation to sync"}
        
        # Check if source is a Group Reservation
        if frappe.db.exists("Group Reservation", reservation.source_reference):
            group_doc = frappe.get_doc("Group Reservation", reservation.source_reference)
            
            # Find and update the corresponding room row
            room_updated = False
            for room_row in group_doc.rooms_table:
                if room_row.room == reservation.room:
                    room_row.arrival_date = reservation.arrival_date
                    room_row.departure_date = reservation.departure_date
                    room_row.room_rate = reservation.room_rate
                    
                    # Use balance if available, otherwise total_amount
                    room_row.amount = flt(reservation.balance) if reservation.balance is not None else flt(reservation.total_amount)
                    room_updated = True
                    break
            
            if room_updated:
                # Recalculate group totals
                group_doc.calculate_total_amount()
                
                # Save without triggering validation loops
                group_doc.flags.ignore_validate = True
                group_doc.flags.from_room_reservation_sync = True
                group_doc.save(ignore_permissions=True)
                
                frappe.db.commit()
                
                return {
                    "success": True,
                    "message": f"Synced to Group Reservation {reservation.source_reference}",
                    "group_reservation": reservation.source_reference
                }
        
        return {"success": True, "message": "No sync needed"}
        
    except Exception as e:
        frappe.logger().error(f"Error syncing to Group Reservation: {str(e)}")
        return {
            "success": False,
            "error": str(e)
        }

@frappe.whitelist()
def force_update_reservation_from_bills(confirmation_no):
    """Force update Room Reservation from all associated bills and refresh the document"""
    try:
        # Calculate totals from all bills
        total_charges = frappe.db.sql("""
            SELECT COALESCE(SUM(total_amount), 0) as total
            FROM `tabGuest Bill` 
            WHERE confirmation_no = %s 
            AND docstatus = 1
            AND status != 'Cancelled'
        """, (confirmation_no,))[0][0] or 0
        
        total_payments = frappe.db.sql("""
            SELECT COALESCE(SUM(gb_payments.amount), 0) as total
            FROM `tabGuest Bill` gb
            INNER JOIN `tabGuest Bill Payments` gb_payments ON gb.name = gb_payments.parent
            WHERE gb.confirmation_no = %s 
            AND gb.docstatus = 1
            AND gb.status != 'Cancelled'
        """, (confirmation_no,))[0][0] or 0
        
        balance = flt(total_charges) - flt(total_payments)
        
        # Get the Room Reservation document
        reservation_doc = frappe.get_doc("Room Reservation", confirmation_no)
        
        # Update using db_set with update_modified=True to trigger form refresh
        reservation_doc.db_set('debit', total_charges, update_modified=True)
        reservation_doc.db_set('credit', total_payments, update_modified=True)
        reservation_doc.db_set('balance', balance, update_modified=True)
        reservation_doc.db_set('total_amount', balance, update_modified=True)
        reservation_doc.db_set('last_updated', now_datetime(), update_modified=True)
        
        # Force save the document to ensure all changes are persisted
        reservation_doc.save(ignore_permissions=True)
        
        # Sync to Group Reservation if applicable
        sync_reservation_to_group_reservation(confirmation_no)
        
        frappe.db.commit()
        
        return {
            "success": True,
            "message": "Reservation updated successfully",
            "debit": total_charges,
            "credit": total_payments,
            "balance": balance,
            "confirmation_no": confirmation_no
        }
        
    except Exception as e:
        frappe.logger().error(f"Error force updating reservation: {str(e)}")
        return {
            "success": False,
            "error": str(e)
        }

def on_bill_item_change(doc, method):
    """Hook function called when Guest Bill Items change"""
    if hasattr(doc, 'parent') and doc.parent:
        try:
            # Get the parent Guest Bill
            parent_bill = frappe.get_doc("Guest Bill", doc.parent)
            if hasattr(parent_bill, 'confirmation_no') and parent_bill.confirmation_no:
                # Force update the reservation
                force_update_reservation_from_bills(parent_bill.confirmation_no)
        except Exception as e:
            frappe.logger().error(f"Error in on_bill_item_change: {str(e)}")

def on_bill_payment_change(doc, method):
    """Hook function called when Guest Bill Payments change"""
    if hasattr(doc, 'parent') and doc.parent:
        try:
            # Get the parent Guest Bill
            parent_bill = frappe.get_doc("Guest Bill", doc.parent)
            if hasattr(parent_bill, 'confirmation_no') and parent_bill.confirmation_no:
                # Force update the reservation
                force_update_reservation_from_bills(parent_bill.confirmation_no)
        except Exception as e:
            frappe.logger().error(f"Error in on_bill_payment_change: {str(e)}")

# Enhanced document event handlers
def on_guest_bill_save(doc, method):
    """Hook function called when Guest Bill is saved"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        try:
            # Force immediate update
            force_update_reservation_from_bills(doc.confirmation_no)
        except Exception as e:
            frappe.logger().error(f"Error in on_guest_bill_save: {str(e)}")

def on_guest_bill_submit(doc, method):
    """Hook function called when Guest Bill is submitted"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        try:
            doc.update_reservation_balance()
        except Exception as e:
            frappe.logger().error(f"Error in on_guest_bill_submit: {str(e)}")

def on_guest_bill_cancel(doc, method):
    """Hook function called when Guest Bill is cancelled"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        try:
            doc.update_reservation_balance(reverse=True)
        except Exception as e:
            frappe.logger().error(f"Error in on_guest_bill_cancel: {str(e)}")

def on_guest_bill_before_save(doc, method):
    """Hook function called before Guest Bill is saved"""
    if hasattr(doc, 'confirmation_no') and doc.confirmation_no:
        try:
            doc.calculate_totals()
            doc.update_payment_status()
        except Exception as e:
            frappe.logger().error(f"Error in on_guest_bill_before_save: {str(e)}")