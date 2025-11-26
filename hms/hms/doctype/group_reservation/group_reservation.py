# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe import _


class GroupReservation(Document):
    def validate(self):
        # Skip validation if this update is coming from Room Reservation sync
        if hasattr(self.flags, 'from_room_reservation_sync') and self.flags.from_room_reservation_sync:
            return
        
        self.validate_dates()
        self.validate_room_count()
        self.validate_duplicate_rooms()
        self.calculate_nights()
        self.calculate_total_nights()
        self.calculate_total_amount()
        self.sync_number_of_rooms()
    
    def sync_number_of_rooms(self):
        """Sync number_of_rooms field with actual rooms in table"""
        if self.rooms_table:
            # Count actual rooms (only count rows with rooms selected)
            actual_room_count = len([room for room in self.rooms_table if room.room])
            # Set number_of_rooms to match actual rooms
            self.number_of_rooms = len(self.rooms_table)  # Total rows, not just filled ones
    
    def on_update(self):
        """Handle document updates"""
        # Note: Auto-sync is now handled via JavaScript for better user control
        # Only log significant changes if needed
        pass
    
    def validate_dates(self):
        if self.arrival_date and self.departure_date:
            if self.departure_date <= self.arrival_date:
                frappe.throw(_("Departure date must be after arrival date"))
    
    def validate_room_count(self):
        if self.rooms_table and len(self.rooms_table) > self.number_of_rooms:
            frappe.throw(_("Number of selected rooms ({0}) cannot exceed the specified number of rooms ({1})").format(
                len(self.rooms_table), self.number_of_rooms
            ))
    
    def validate_duplicate_rooms(self):
        room_list = []
        for room in self.rooms_table:
            if room.room in room_list:
                frappe.throw(_("Room {0} is selected multiple times. Please remove duplicates.").format(room.room))
            room_list.append(room.room)
    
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
            self.calculate_total_nights()
    
    def calculate_total_nights(self):
        total_nights = 0
        if self.rooms_table:
            for room in self.rooms_table:
                # Calculate nights for this specific room
                nights = 0
                if room.arrival_date and room.departure_date:
                    from datetime import datetime
                    arrival = datetime.strptime(str(room.arrival_date), '%Y-%m-%d %H:%M:%S')
                    departure = datetime.strptime(str(room.departure_date), '%Y-%m-%d %H:%M:%S')
                    
                    time_diff = departure - arrival
                    nights = time_diff.days
                    if time_diff.seconds > 0:
                        nights += 1
                else:
                    nights = self.number_of_nights or 0
                
                total_nights += nights
            
            self.total_number_of_nights = total_nights
        elif self.number_of_nights and self.number_of_rooms:
            # Fallback to number_of_rooms if rooms_table is empty
            self.total_number_of_nights = self.number_of_nights * self.number_of_rooms
    
    def calculate_total_amount(self):
        total = 0
        for room in self.rooms_table:
            # Calculate nights for this specific room
            nights = 0
            if room.arrival_date and room.departure_date:
                from datetime import datetime
                arrival = datetime.strptime(str(room.arrival_date), '%Y-%m-%d %H:%M:%S')
                departure = datetime.strptime(str(room.departure_date), '%Y-%m-%d %H:%M:%S')
                
                time_diff = departure - arrival
                nights = time_diff.days
                if time_diff.seconds > 0:
                    nights += 1
            else:
                nights = self.number_of_nights or 0
            
            # Calculate amount for this room
            if room.room_rate and nights > 0:
                room.amount = room.room_rate * nights
            else:
                room.amount = 0
                
            total += room.amount
        
        self.total_amount = total
    
    def update_room_reservations(self):
        """Update room reservations based on current rooms table"""
        # Get existing room reservations for this group
        existing_reservations = frappe.get_all("Room Reservation", 
            filters={"source_reference": self.name},
            fields=["name", "room", "docstatus"]
        )
        
        # Create a set of existing rooms for quick lookup
        existing_rooms = {res["room"]: {"name": res["name"], "docstatus": res["docstatus"]} for res in existing_reservations}
        current_rooms = {room.room for room in self.rooms_table if room.room}
        
        # Handle room reservations that are no longer in the table (DELETE)
        rooms_to_remove = set(existing_rooms.keys()) - current_rooms
        for room_to_remove in rooms_to_remove:
            reservation_data = existing_rooms[room_to_remove]
            reservation_name = reservation_data["name"]
            try:
                self._handle_room_reservation_removal(reservation_name)
            except Exception as e:
                frappe.log_error(title="Error removing room reservation", message=f"Error removing room reservation {reservation_name}: {str(e)}")
        
        # Create or update room reservations for current rooms
        for room_data in self.rooms_table:
            if not room_data.room:
                continue
                
            if room_data.room in existing_rooms:
                # Update existing reservation WITHOUT canceling
                reservation_name = existing_rooms[room_data.room]["name"]
                try:
                    reservation_doc = frappe.get_doc("Room Reservation", reservation_name)
                    
                    # Store original docstatus
                    original_docstatus = reservation_doc.docstatus
                    
                    # Temporarily make it editable if submitted
                    if reservation_doc.docstatus == 1:
                        frappe.db.sql("""
                            UPDATE `tabRoom Reservation` 
                            SET docstatus = 0 
                            WHERE name = %s
                        """, (reservation_name,))
                        
                        # Reload the document to get updated docstatus
                        reservation_doc.reload()
                    
                    # Update fields
                    self._update_reservation_fields(reservation_doc, room_data)
                    reservation_doc.save(ignore_permissions=True)
                    
                    # Restore original docstatus if it was submitted
                    if original_docstatus == 1:
                        frappe.db.sql("""
                            UPDATE `tabRoom Reservation` 
                            SET docstatus = 1 
                            WHERE name = %s
                        """, (reservation_name,))
                    
                    # Update associated Guest Bill if exists
                    self._update_guest_bill_if_exists(reservation_name, room_data)
                    
                except Exception as e:
                    frappe.log_error(title="Error updating room reservation", message=f"Error updating room reservation {reservation_name}: {str(e)}")
            else:
                # Create new reservation
                try:
                    room_reservation = frappe.new_doc("Room Reservation")
                    self._update_reservation_fields(room_reservation, room_data)
                    room_reservation.insert(ignore_permissions=True)
                    room_reservation.submit()
                    
                except Exception as e:
                    frappe.log_error(title="Error creating room reservation", message=f"Error creating room reservation for room {room_data.room}: {str(e)}")
        
        frappe.db.commit()
        
        # Update status
        self.db_set('status', 'Processed')
        
        # Count current reservations
        current_count = len([room for room in self.rooms_table if room.room])
        frappe.msgprint(_("Room Reservations updated successfully. {0} reservations processed.").format(current_count))
    
    def _handle_room_reservation_removal(self, reservation_name):
        """Handle the removal of a room reservation and its associated guest bill"""
        reservation_doc = frappe.get_doc("Room Reservation", reservation_name)
        
        # Get associated guest bill
        guest_bill_name = None
        try:
            guest_bill_name = frappe.db.get_value("Guest Bill", {"confirmation_no": reservation_name}, "name")
        except:
            pass
        
        # Handle guest bill first if it exists
        if guest_bill_name:
            try:
                guest_bill_doc = frappe.get_doc("Guest Bill", guest_bill_name)
                
                # Cancel and delete guest bill
                if guest_bill_doc.docstatus == 1:
                    guest_bill_doc.cancel()
                
                frappe.delete_doc("Guest Bill", guest_bill_name, force=1)
                frappe.db.commit()
                
            except Exception as e:
                frappe.log_error(title="Error deleting guest bill", message=f"Error deleting guest bill {guest_bill_name}: {str(e)}")
                # Continue with reservation cancellation even if bill deletion fails
        
        # Handle room reservation
        try:
            if reservation_doc.docstatus == 1:
                # Cancel the reservation
                reservation_doc.cancel()
            
            # Delete the reservation
            frappe.delete_doc("Room Reservation", reservation_name, force=1)
            frappe.db.commit()
            
        except Exception as e:
            # If we can't delete, just cancel it
            if reservation_doc.docstatus == 1:
                reservation_doc.cancel()
            elif reservation_doc.docstatus == 0:
                # Set status to cancelled for draft documents
                reservation_doc.db_set('status', 'Cancelled')
            
            frappe.log_error(title="Error deleting room reservation", message=f"Room reservation {reservation_name} cancelled but could not be deleted: {str(e)}")
            frappe.db.commit()
    
    def _update_reservation_fields(self, reservation_doc, room_data):
        """Helper method to update reservation document fields"""
        # Copy main data
        reservation_doc.source_reference = self.name
        reservation_doc.status = "Pending"
        reservation_doc.guest_name = self.guest_name
        
        # Use room-specific dates if available, otherwise use main dates
        reservation_doc.arrival_date = room_data.arrival_date if room_data.arrival_date else self.arrival_date
        reservation_doc.departure_date = room_data.departure_date if room_data.departure_date else self.departure_date
        
        reservation_doc.booking_source = self.booking_source
        reservation_doc.customer = self.customer
        reservation_doc.phone = self.phone
        reservation_doc.email = self.email
        reservation_doc.special_requests = self.special_requests
        
        # Calculate nights based on room-specific dates or main dates
        if reservation_doc.arrival_date and reservation_doc.departure_date:
            from datetime import datetime
            arrival = datetime.strptime(str(reservation_doc.arrival_date), '%Y-%m-%d %H:%M:%S')
            departure = datetime.strptime(str(reservation_doc.departure_date), '%Y-%m-%d %H:%M:%S')
            
            time_diff = departure - arrival
            nights = time_diff.days
            if time_diff.seconds > 0:
                nights += 1
            
            reservation_doc.number_of_nights = nights
        else:
            reservation_doc.number_of_nights = self.number_of_nights
        
        reservation_doc.room_type = room_data.room_type
        reservation_doc.mode_of_payment = self.mode_of_payment
        reservation_doc.currency = room_data.currency
        
        # Room specific data
        reservation_doc.room = room_data.room
        reservation_doc.room_rate = room_data.room_rate
        
        # Calculate total amount based on room-specific nights and rate
        if reservation_doc.room_rate and reservation_doc.number_of_nights:
            reservation_doc.total_amount = reservation_doc.room_rate * reservation_doc.number_of_nights
        else:
            reservation_doc.total_amount = room_data.amount
    
    def _update_guest_bill_if_exists(self, reservation_name, room_data):
        """Update the associated Guest Bill without canceling it"""
        try:
            guest_bill_name = frappe.db.get_value("Guest Bill", {"confirmation_no": reservation_name}, "name")
            
            if guest_bill_name:
                guest_bill_doc = frappe.get_doc("Guest Bill", guest_bill_name)
                
                # Store original docstatus
                original_docstatus = guest_bill_doc.docstatus
                
                # Temporarily make it editable if submitted
                if guest_bill_doc.docstatus == 1:
                    frappe.db.sql("""
                        UPDATE `tabGuest Bill` 
                        SET docstatus = 0 
                        WHERE name = %s
                    """, (guest_bill_name,))
                    
                    # Reload the document
                    guest_bill_doc.reload()
                
                # Calculate new nights and amount
                nights = 0
                if room_data.arrival_date and room_data.departure_date:
                    from datetime import datetime
                    arrival = datetime.strptime(str(room_data.arrival_date), '%Y-%m-%d %H:%M:%S')
                    departure = datetime.strptime(str(room_data.departure_date), '%Y-%m-%d %H:%M:%S')
                    
                    time_diff = departure - arrival
                    nights = time_diff.days
                    if time_diff.seconds > 0:
                        nights += 1
                else:
                    nights = self.number_of_nights or 0
                
                # Update room charge items in the bill
                for item in guest_bill_doc.items:
                    if "Room Charge" in item.item and room_data.room in item.item:
                        item.qty = nights
                        item.rate = room_data.room_rate or 0
                        item.amount = (room_data.room_rate or 0) * nights
                
                # Recalculate total
                total_amount = sum(item.amount for item in guest_bill_doc.items)
                guest_bill_doc.total_amount = total_amount
                
                # Save the bill
                guest_bill_doc.save(ignore_permissions=True)
                
                # Restore original docstatus if it was submitted
                if original_docstatus == 1:
                    frappe.db.sql("""
                        UPDATE `tabGuest Bill` 
                        SET docstatus = 1 
                        WHERE name = %s
                    """, (guest_bill_name,))
                
        except Exception as e:
            frappe.log_error(
                title="Error updating guest bill", 
                message=f"Error updating guest bill for reservation {reservation_name}: {str(e)}"
            )


@frappe.whitelist()
def update_room_reservations(group_reservation_name):
    """API method to update room reservations"""
    doc = frappe.get_doc("Group Reservation", group_reservation_name)
    doc.update_room_reservations()
    return {"status": "success", "message": "Room reservations updated successfully"}


@frappe.whitelist()
def sync_room_changes_only(group_reservation_name):
    """
    API method to sync only changes without deleting any reservations
    Used for real-time updates without row removal
    """
    try:
        doc = frappe.get_doc("Group Reservation", group_reservation_name)
        
        # Get existing room reservations for this group
        existing_reservations = frappe.get_all("Room Reservation", 
            filters={"source_reference": doc.name},
            fields=["name", "room", "docstatus"]
        )
        
        # Create a set of existing rooms for quick lookup
        existing_rooms = {res["room"]: {"name": res["name"], "docstatus": res["docstatus"]} for res in existing_reservations}
        
        # Only update existing reservations, don't delete or create new ones
        for room_data in doc.rooms_table:
            if not room_data.room:
                continue
                
            if room_data.room in existing_rooms:
                # Update existing reservation WITHOUT canceling
                reservation_name = existing_rooms[room_data.room]["name"]
                try:
                    reservation_doc = frappe.get_doc("Room Reservation", reservation_name)
                    
                    # Store original docstatus
                    original_docstatus = reservation_doc.docstatus
                    
                    # Temporarily make it editable if submitted
                    if reservation_doc.docstatus == 1:
                        frappe.db.sql("""
                            UPDATE `tabRoom Reservation` 
                            SET docstatus = 0 
                            WHERE name = %s
                        """, (reservation_name,))
                        
                        # Reload the document to get updated docstatus
                        reservation_doc.reload()
                    
                    # Update fields
                    doc._update_reservation_fields(reservation_doc, room_data)
                    reservation_doc.save(ignore_permissions=True)
                    
                    # Restore original docstatus if it was submitted
                    if original_docstatus == 1:
                        frappe.db.sql("""
                            UPDATE `tabRoom Reservation` 
                            SET docstatus = 1 
                            WHERE name = %s
                        """, (reservation_name,))
                    
                    # Update associated Guest Bill if exists
                    doc._update_guest_bill_if_exists(reservation_name, room_data)
                    
                except Exception as e:
                    frappe.log_error(title="Error syncing room reservation", message=f"Error syncing room reservation {reservation_name}: {str(e)}")
        
        frappe.db.commit()
        return {"status": "success", "message": "Room reservations synced successfully"}
        
    except Exception as e:
        frappe.log_error(title="Error in sync_room_changes_only", message=f"Error syncing changes for {group_reservation_name}: {str(e)}")
        return {"status": "error", "message": str(e)}


@frappe.whitelist()
def delete_room_reservation_safely(reservation_name):
    """
    Safely delete a room reservation and its associated guest bill
    This function can be used independently when needed
    """
    try:
        reservation_doc = frappe.get_doc("Room Reservation", reservation_name)
        
        # Get associated guest bill
        guest_bill_name = None
        try:
            guest_bill_name = frappe.db.get_value("Guest Bill", {"confirmation_no": reservation_name}, "name")
        except:
            pass
        
        # Handle guest bill first if it exists
        if guest_bill_name:
            try:
                guest_bill_doc = frappe.get_doc("Guest Bill", guest_bill_name)
                
                # Cancel and delete guest bill
                if guest_bill_doc.docstatus == 1:
                    guest_bill_doc.cancel()
                
                frappe.delete_doc("Guest Bill", guest_bill_name, force=1)
                frappe.msgprint(_("Guest Bill {0} deleted successfully").format(guest_bill_name))
                
            except Exception as e:
                frappe.log_error(title="Error deleting guest bill", message=f"Error deleting guest bill {guest_bill_name}: {str(e)}")
                frappe.throw(_("Error deleting associated Guest Bill: {0}").format(str(e)))
        
        # Handle room reservation
        try:
            if reservation_doc.docstatus == 1:
                # Cancel the reservation
                reservation_doc.cancel()
            
            # Delete the reservation
            frappe.delete_doc("Room Reservation", reservation_name, force=1)
            frappe.db.commit()
            
            return {
                "status": "success", 
                "message": f"Room Reservation {reservation_name} and associated Guest Bill deleted successfully"
            }
            
        except Exception as e:
            # If we can't delete, just cancel it
            if reservation_doc.docstatus == 1:
                reservation_doc.cancel()
            elif reservation_doc.docstatus == 0:
                # Set status to cancelled for draft documents
                reservation_doc.db_set('status', 'Cancelled')
            
            frappe.db.commit()
            return {
                "status": "partial_success", 
                "message": f"Room Reservation {reservation_name} cancelled but could not be deleted due to: {str(e)}"
            }
            
    except Exception as e:
        frappe.log_error(title="Error in delete_room_reservation_safely", message=f"Error processing reservation {reservation_name}: {str(e)}")
        frappe.throw(_("Error processing Room Reservation: {0}").format(str(e)))