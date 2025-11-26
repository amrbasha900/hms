# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document


class ArrivalLogs(Document):
    def validate(self):
        # Check if status is changing to "Check-In"
        if self.status == "Check-In" and self.has_value_changed("status"):
            # Set check-in time if not already set
            if not self.check_in_time:
                self.check_in_time = frappe.utils.now()
            
            # Check if a Guest In House record already exists for this arrival log
            existing = frappe.db.exists("Guest In House", {"arrival_log": self.name})
            
            if not existing:
                # Create a new Guest In House record
                guest_in_house = frappe.new_doc("Guest In House")
                guest_in_house.arrival_log = self.name
                guest_in_house.reservation = self.reservation
                guest_in_house.guest_name = self.guest_name
                guest_in_house.customer = self.customer
                guest_in_house.phone = self.phone
                guest_in_house.email = self.email
                guest_in_house.check_in_time = self.check_in_time
                guest_in_house.expected_check_out_time = self.departure_date
                guest_in_house.room_type = self.room_type
                guest_in_house.room = self.room
                guest_in_house.number_of_nights = self.number_of_nights
                guest_in_house.mode_of_payment = self.mode_of_payment
                guest_in_house.payment_status = self.payment_status
                guest_in_house.currency = self.currency
                guest_in_house.room_rate = self.room_rate
                guest_in_house.total_amount = self.total_amount
                guest_in_house.special_requests = self.special_requests
                guest_in_house.status = "In-House"
                guest_in_house.insert(ignore_permissions=True)
                
                frappe.msgprint(f"Guest In House record {guest_in_house.name} created successfully.")
        
        # Check if status is changing to "Check-Out"
        elif self.status == "Check-Out" and self.has_value_changed("status"):
            # Set check-out time if not already set
            if not self.check_out_time:
                self.check_out_time = frappe.utils.now()
            
            # Update the Guest In House record if it exists
            guest_in_house = frappe.db.get_value("Guest In House", {"arrival_log": self.name}, "name")
            if guest_in_house:
                frappe.db.set_value("Guest In House", guest_in_house, "status", "Check-Out")
                frappe.msgprint(f"Guest In House record {guest_in_house} updated to Check-Out status.")
    
    def on_update(self):
        # Update related Guest In House record if room is changed
        if self.has_value_changed("room") or self.has_value_changed("room_type"):
            guest_in_house = frappe.db.get_value("Guest In House", {"arrival_log": self.name}, "name")
            if guest_in_house:
                frappe.db.set_value("Guest In House", guest_in_house, {
                    "room": self.room,
                    "room_type": self.room_type
                })
                frappe.msgprint(f"Guest In House record {guest_in_house} updated with new room information.")