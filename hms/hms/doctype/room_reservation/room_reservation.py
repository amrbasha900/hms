# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe import _
from frappe.utils.data import flt


class RoomReservation(Document):
    def validate(self):
        self.validate_dates()
        self.validate_room_availability()
        self.validate_room_status()
        self.calculate_nights()
        self.calculate_total_amount()
    
    def validate_dates(self):
        if self.arrival_date and self.departure_date:
            if self.departure_date <= self.arrival_date:
                frappe.throw(_("Departure date must be after arrival date"))
    
    def validate_room_availability(self):
        """Check if room is available for the selected period"""
        if not (self.room and self.arrival_date and self.departure_date):
            return
        
        # Build query conditions
        conditions = []
        values = []
        
        # Check for overlapping reservations
        # Overlap occurs when: arrival < other_departure AND departure > other_arrival
        conditions.append("room = %s")
        values.append(self.room)
        
        conditions.append("arrival_date < %s")
        values.append(self.departure_date)
        
        conditions.append("departure_date > %s")
        values.append(self.arrival_date)
        
        conditions.append("docstatus = 1")  # Only submitted reservations
        
        # Exclude current document if updating
        if self.name:
            conditions.append("name != %s")
            values.append(self.name)
        
        # Check for conflicting reservations
        conflicting_reservations = frappe.db.sql("""
            SELECT name, guest_name, arrival_date, departure_date
            FROM `tabRoom Reservation`
            WHERE {conditions} AND status != 'Cancelled'
        """.format(conditions=" AND ".join(conditions)), values, as_dict=1)
        
        if conflicting_reservations:
            conflict_details = []
            for conflict in conflicting_reservations:
                arrival_str = frappe.format(conflict.arrival_date, {"fieldtype": "Datetime"})
                departure_str = frappe.format(conflict.departure_date, {"fieldtype": "Datetime"})
                conflict_details.append(
                    f"• {conflict.name} ({conflict.guest_name}): {arrival_str} to {departure_str}"
                )
            
            frappe.throw(_(
                "Room {0} is not available for the selected period ({1} to {2}).<br><br>"
                "<b>Conflicting Reservations:</b><br>{3}"
            ).format(
                self.room,
                frappe.format(self.arrival_date, {"fieldtype": "Datetime"}),
                frappe.format(self.departure_date, {"fieldtype": "Datetime"}),
                "<br>".join(conflict_details)
            ))
    
    def validate_room_status(self):
        """Check if room has maintenance/status issues during the reservation period"""
        if not (self.room and self.arrival_date and self.departure_date):
            return
        
        from frappe.utils import getdate
        
        # Get arrival and departure dates as date objects
        arrival_date = getdate(self.arrival_date)
        departure_date = getdate(self.departure_date)
        
        # Check for room status entries that overlap with reservation period
        room_status_issues = frappe.db.sql("""
            SELECT 
                rs.from_date,
                rs.to_date,
                rs.reason,
                rs.idx
            FROM 
                `tabRoom Status` rs
            INNER JOIN 
                `tabRoom` r ON rs.parent = r.name
            WHERE 
                rs.parent = %s
                AND rs.docstatus = 0
                AND (
                    (DATE(rs.from_date) <= %s AND DATE(rs.to_date) >= %s)
                    OR (DATE(rs.from_date) BETWEEN %s AND %s)
                    OR (DATE(rs.to_date) BETWEEN %s AND %s)
                )
            ORDER BY rs.from_date
        """, (
            self.room, 
            departure_date, arrival_date,  # Check if status period covers reservation
            arrival_date, departure_date,   # Check if status starts during reservation
            arrival_date, departure_date    # Check if status ends during reservation
        ), as_dict=1)
        
        if room_status_issues:
            issue_details = []
            for issue in room_status_issues:
                # Handle potential date order issues
                issue_from = getdate(issue.from_date)
                issue_to = getdate(issue.to_date)
                
                # Fix reversed dates if necessary
                if issue_to < issue_from:
                    issue_from, issue_to = issue_to, issue_from
                
                from_str = frappe.format(issue_from, {"fieldtype": "Date"})
                to_str = frappe.format(issue_to, {"fieldtype": "Date"})
                
                issue_details.append(
                    f"• {issue.reason}: {from_str} to {to_str}"
                )
            
            frappe.throw(_(
                "Room {0} is not available for the selected period ({1} to {2}) due to maintenance/status issues.<br><br>"
                "<b>Room Status Issues:</b><br>{3}<br><br>"
                "Please select different dates or contact maintenance to resolve these issues."
            ).format(
                self.room,
                frappe.format(arrival_date, {"fieldtype": "Date"}),
                frappe.format(departure_date, {"fieldtype": "Date"}),
                "<br>".join(issue_details)
            ))
    
    def calculate_nights(self):
        if self.arrival_date and self.departure_date:
            from datetime import datetime
            arrival = datetime.strptime(str(self.arrival_date), '%Y-%m-%d %H:%M:%S')
            departure = datetime.strptime(str(self.departure_date), '%Y-%m-%d %H:%M:%S')
            
            time_diff = departure - arrival
            nights = time_diff.days
            if time_diff.seconds > 0:
                nights += 1
            
            self.number_of_nights = nights
    
    def calculate_total_amount(self):
        if self.room_rate and self.number_of_nights:
            if self.fixed_charge and self.fixed_charge_amount:
                self.total_amount = (self.room_rate * self.number_of_nights) + self.fixed_charge_amount
            else:
                self.total_amount = self.room_rate * self.number_of_nights
    
    def on_update_after_submit(self):
        """Allow updates to certain fields after submission and revalidate room availability"""
        # Revalidate room availability and room status when key fields are updated after submission
        if self.has_value_changed('room') or self.has_value_changed('arrival_date') or self.has_value_changed('departure_date'):
            self.validate_room_availability()
            self.validate_room_status()
    
    def on_submit(self):
        """Create Guest Bill when Room Reservation is submitted"""
        self.create_guest_bill()
    
    def create_guest_bill(self):
        """Create a single Guest Bill for this Room Reservation"""
        # Check if Guest Bill already exists for this reservation
        existing_bill = frappe.db.exists("Guest Bill", {"confirmation_no": self.name})
        
        if existing_bill:
            frappe.msgprint(_("Guest Bill {0} already exists for this reservation").format(existing_bill))
            return existing_bill
        
        # Create new Guest Bill
        guest_bill = frappe.new_doc("Guest Bill")
        guest_bill.confirmation_no = self.name
        guest_bill.guest_name = self.guest_name
        guest_bill.customer = self.customer
        guest_bill.room = self.room
        guest_bill.posting_date = frappe.utils.today()
        guest_bill.status = "Due"
        
        # Add room charges as initial item if room_rate exists
        if self.room_rate and self.number_of_nights:
            room_charge_amount = self.room_rate * self.number_of_nights
            
            # Add room charge item
            guest_bill.append("items", {
                "item": f"Room Charge - {self.room}",
                "qty": self.number_of_nights,
                "rate": self.room_rate,
                "amount": room_charge_amount
            })
            
        # Add fixed charge if applicable
        if self.fixed_charge and self.fixed_charge_amount:
            guest_bill.append("items", {
                "item": "Fixed Charge",
                "qty": 1,
                "rate": self.fixed_charge_amount,
                "amount": self.fixed_charge_amount
            })
        
        # Calculate total
        total_amount = 0
        for item in guest_bill.items:
            total_amount += item.amount
        
        guest_bill.total_amount = total_amount
        
        # Save and submit the Guest Bill
        guest_bill.insert()
        guest_bill.submit()
        
        frappe.msgprint(_("Guest Bill {0} created successfully").format(guest_bill.name))
        return guest_bill.name
    
    def get_guest_bill(self):
        """Get the Guest Bill associated with this reservation"""
        bill = frappe.db.get_value("Guest Bill", {"confirmation_no": self.name}, "name")
        return bill

        # Add these functions to room_reservation.py

    def on_update_after_submit(self):
        """Allow updates to certain fields after submission and sync with Group Reservation"""
        # Revalidate room availability and room status when key fields are updated after submission
        if self.has_value_changed('room') or self.has_value_changed('arrival_date') or self.has_value_changed('departure_date'):
            self.validate_room_availability()
            self.validate_room_status()
            
            # Sync changes back to Group Reservation if this reservation came from one
            self.sync_to_group_reservation()
        
        # Sync amount changes when total_amount changes
        if self.has_value_changed('total_amount'):
            self.sync_amount_to_group_reservation()

    def sync_to_group_reservation(self):
        """Sync Room Reservation changes back to Group Reservation table"""
        if not self.source_reference:
            return
        
        try:
            # Check if source_reference is a Group Reservation
            if frappe.db.exists("Group Reservation", self.source_reference):
                group_doc = frappe.get_doc("Group Reservation", self.source_reference)
                
                # Find the corresponding room in the group reservation table
                room_found = False
                for room_row in group_doc.rooms_table:
                    if room_row.room == self.room:
                        # Update the room row with current reservation data
                        room_row.arrival_date = self.arrival_date
                        room_row.departure_date = self.departure_date
                        room_row.room_rate = self.room_rate
                        room_row.amount = self.total_amount
                        room_found = True
                        break
                
                if room_found:
                    # Save the group reservation without triggering validation loops
                    group_doc.flags.ignore_validate = True
                    group_doc.flags.from_room_reservation_sync = True
                    group_doc.save(ignore_permissions=True)
                    
                    frappe.db.commit()
                    
                    frappe.logger().info(f"Synced Room Reservation {self.name} changes to Group Reservation {self.source_reference}")
                
        except Exception as e:
            frappe.logger().error(f"Error syncing to Group Reservation: {str(e)}")

    def sync_amount_to_group_reservation(self):
        """Sync amount changes to Group Reservation when debit/credit changes"""
        if not self.source_reference:
            return
        
        try:
            if frappe.db.exists("Group Reservation", self.source_reference):
                group_doc = frappe.get_doc("Group Reservation", self.source_reference)
                
                # Find and update the corresponding room amount
                for room_row in group_doc.rooms_table:
                    if room_row.room == self.room:
                        # Use the current balance (debit - credit) as the amount
                        current_balance = flt(self.balance) if hasattr(self, 'balance') and self.balance else flt(self.total_amount)
                        room_row.amount = current_balance
                        break
                
                # Recalculate group totals
                group_doc.calculate_total_amount()
                
                # Save without triggering loops
                group_doc.flags.ignore_validate = True
                group_doc.flags.from_room_reservation_sync = True
                group_doc.save(ignore_permissions=True)
                
                frappe.db.commit()
                
        except Exception as e:
            frappe.logger().error(f"Error syncing amount to Group Reservation: {str(e)}")

@frappe.whitelist()
def update_reservation_amount_from_billing(reservation_name):
    """Update Room Reservation amount field based on current billing balance"""
    try:
        reservation = frappe.get_doc("Room Reservation", reservation_name)
        
        # Calculate current balance from debit and credit
        debit = flt(reservation.debit) if hasattr(reservation, 'debit') else 0
        credit = flt(reservation.credit) if hasattr(reservation, 'credit') else 0
        current_balance = debit - credit
        
        # Update total_amount to reflect current balance
        if current_balance != flt(reservation.total_amount):
            # Use db_set to update submitted document
            reservation.db_set('total_amount', current_balance)
            
            # Sync to Group Reservation if applicable
            reservation.sync_amount_to_group_reservation()
            
            frappe.db.commit()
            
            return {
                "success": True,
                "message": f"Updated reservation amount from {reservation.total_amount} to {current_balance}",
                "old_amount": reservation.total_amount,
                "new_amount": current_balance
            }
        
        return {
            "success": True,
            "message": "No update needed - amounts already match",
            "amount": current_balance
        }
        
    except Exception as e:
        return {
            "success": False,
            "error": str(e)
        }

@frappe.whitelist()
def add_item_to_bill(bill_name, item, qty, rate, amount):
    """
    Add item to Guest Bill - maintains single bill per reservation
    This function adds items to existing bills without creating new ones
    """
    try:
        # Get the current bill
        bill_doc = frappe.get_doc("Guest Bill", bill_name)
        
        # Store original docstatus
        original_docstatus = bill_doc.docstatus
        
        # If bill is submitted, temporarily make it editable
        if bill_doc.docstatus == 1:
            # Update docstatus directly in database to bypass validation
            frappe.db.sql("""
                UPDATE `tabGuest Bill` 
                SET docstatus = 0 
                WHERE name = %s
            """, (bill_name,))
            
            # Reload the document to get updated docstatus
            bill_doc.reload()
        
        # Add new item to the bill
        new_item = bill_doc.append("items", {
            "item": item,
            "qty": float(qty),
            "rate": float(rate),
            "amount": float(amount)
        })
        
        # Recalculate total amount
        total = 0
        for item_row in bill_doc.items:
            total += float(item_row.amount)
        
        bill_doc.total_amount = total
        
        # Save the bill
        bill_doc.save(ignore_permissions=True)
        
        # If it was originally submitted, submit it again
        if original_docstatus == 1:
            bill_doc.submit()
        
        # Commit the transaction
        frappe.db.commit()
        
        return {
            "success": True,
            "bill_name": bill_doc.name,
            "message": f"Item '{item}' added successfully to bill {bill_doc.name}",
            "new_total": bill_doc.total_amount
        }
        
    except Exception as e:
        # Rollback in case of error
        frappe.db.rollback()
        
        # Log the error for debugging
        frappe.log_error(f"Error adding item to bill {bill_name}: {str(e)}", "Add Item to Bill Error")
        
        return {
            "success": False,
            "message": f"Error: {str(e)}"
        }

