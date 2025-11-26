# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe.model.document import Document
from frappe import _
from datetime import datetime, timedelta
import math


class MeetingRoomReservation(Document):
    def validate(self):
        self.validate_dates()
        self.validate_room_capacity()
        self.validate_room_availability()
        self.fetch_room_details()
        self.calculate_duration()
        self.calculate_amounts()
        self.calculate_break_durations()
        self.calculate_financial_summary()
    
    def validate_dates(self):
        """Validate start and end datetime"""
        if self.start_datetime and self.end_datetime:
            if self.end_datetime <= self.start_datetime:
                frappe.throw(_("End datetime must be after start datetime"))
            
            # Check if meeting is not in the past (except for today)
            now = datetime.now()
            start_dt = datetime.strptime(str(self.start_datetime), '%Y-%m-%d %H:%M:%S')
            
            if start_dt < now - timedelta(hours=1):  # Allow 1 hour buffer for same day bookings
                frappe.throw(_("Cannot book meeting room for past dates"))
    
    def validate_room_capacity(self):
        """Validate room capacity against number of persons"""
        if self.meeting_room and self.number_of_persons:
            room_capacity = frappe.db.get_value("Room", self.meeting_room, "capacity")
            
            if room_capacity and self.number_of_persons > room_capacity:
                frappe.throw(_(
                    "Number of persons ({0}) exceeds room capacity ({1})"
                ).format(self.number_of_persons, room_capacity))
    
    def validate_room_availability(self):
        """Check if meeting room is available for the selected period"""
        if not (self.meeting_room and self.start_datetime and self.end_datetime):
            return
        
        # Build query conditions for overlapping reservations
        conditions = []
        values = []
        
        conditions.append("meeting_room = %s")
        values.append(self.meeting_room)
        
        conditions.append("start_datetime < %s")
        values.append(self.end_datetime)
        
        conditions.append("end_datetime > %s")
        values.append(self.start_datetime)
        
        conditions.append("docstatus = 1")  # Only submitted reservations
        conditions.append("status NOT IN ('Cancelled', 'No Show')")
        
        # Exclude current document if updating
        if self.name:
            conditions.append("name != %s")
            values.append(self.name)
        
        # Check for conflicting reservations
        conflicting_reservations = frappe.db.sql("""
            SELECT name, meeting_title, organizer_name, start_datetime, end_datetime
            FROM `tabMeeting Room Reservation`
            WHERE {conditions}
        """.format(conditions=" AND ".join(conditions)), values, as_dict=1)
        
        if conflicting_reservations:
            conflict_details = []
            for conflict in conflicting_reservations:
                start_str = frappe.format(conflict.start_datetime, {"fieldtype": "Datetime"})
                end_str = frappe.format(conflict.end_datetime, {"fieldtype": "Datetime"})
                conflict_details.append(
                    f"• {conflict.name} - {conflict.meeting_title} ({conflict.organizer_name}): {start_str} to {end_str}"
                )
            
            frappe.throw(_(
                "Meeting room {0} is not available for the selected period ({1} to {2}).<br><br>"
                "<b>Conflicting Reservations:</b><br>{3}"
            ).format(
                self.meeting_room,
                frappe.format(self.start_datetime, {"fieldtype": "Datetime"}),
                frappe.format(self.end_datetime, {"fieldtype": "Datetime"}),
                "<br>".join(conflict_details)
            ))
    
    def fetch_room_details(self):
        """Fetch room type and rate from room"""
        if self.meeting_room:
            room_doc = frappe.get_doc("Room", self.meeting_room)
            self.room_type = room_doc.room_type
            
            # Get rate from room if not already set
            if not self.hourly_rate and hasattr(room_doc, 'rate') and room_doc.rate:
                self.hourly_rate = room_doc.rate
    
    def calculate_duration(self):
        """Calculate duration in hours"""
        if self.start_datetime and self.end_datetime:
            start_dt = datetime.strptime(str(self.start_datetime), '%Y-%m-%d %H:%M:%S')
            end_dt = datetime.strptime(str(self.end_datetime), '%Y-%m-%d %H:%M:%S')
            
            duration_seconds = (end_dt - start_dt).total_seconds()
            self.duration_hours = round(duration_seconds / 3600, 2)
    
    def calculate_amounts(self):
        """Calculate base amount, discount, and total amount"""
        # Calculate base amount
        if self.hourly_rate and self.duration_hours:
            self.base_amount = self.hourly_rate * self.duration_hours
        else:
            self.base_amount = 0
        
        # Calculate discount amount
        if self.discount_percent and self.base_amount:
            self.discount_amount = (self.base_amount * self.discount_percent) / 100
        else:
            self.discount_amount = 0
        
        # Calculate total amount
        subtotal = self.base_amount - self.discount_amount + (self.additional_charges or 0)
        self.total_amount = max(subtotal, 0)  # Ensure non-negative
        
        # Add room rental charge to charges table if not exists
        self.add_room_rental_charge()
    
    def add_room_rental_charge(self):
        """Add room rental charge to charges table"""
        # Check if room rental charge already exists
        room_rental_exists = False
        for charge in self.charges_table:
            if charge.charge_type == "Room Rental":
                # Update existing charge
                charge.quantity = self.duration_hours or 0
                charge.rate = self.hourly_rate or 0
                charge.amount = self.base_amount or 0
                charge.description = f"Room rental for {self.duration_hours} hours"
                room_rental_exists = True
                break
        
        # Add new room rental charge if not exists
        if not room_rental_exists and self.base_amount:
            self.append("charges_table", {
                "charge_type": "Room Rental",
                "description": f"Room rental for {self.duration_hours} hours",
                "charge_date": frappe.utils.today(),
                "quantity": self.duration_hours,
                "rate": self.hourly_rate,
                "amount": self.base_amount
            })
    
    def calculate_break_durations(self):
        """Calculate duration for breaks"""
        for break_item in self.breaks_table:
            if break_item.start_time and break_item.end_time:
                start_time = datetime.strptime(str(break_item.start_time), '%H:%M:%S').time()
                end_time = datetime.strptime(str(break_item.end_time), '%H:%M:%S').time()
                
                # Convert to datetime for calculation
                start_dt = datetime.combine(datetime.today().date(), start_time)
                end_dt = datetime.combine(datetime.today().date(), end_time)
                
                # Handle overnight breaks
                if end_dt <= start_dt:
                    end_dt += timedelta(days=1)
                
                duration_seconds = (end_dt - start_dt).total_seconds()
                break_item.duration_minutes = int(duration_seconds / 60)
    
    def calculate_financial_summary(self):
        """Calculate total charges, payments, and balance"""
        # Calculate total charges
        total_charges = 0
        for charge in self.charges_table:
            if charge.amount:
                total_charges += charge.amount
        self.total_charges = total_charges
        
        # Calculate total payments
        total_payments = 0
        for payment in self.payments_table:
            if payment.amount and payment.payment_status == "Received":
                total_payments += payment.amount
        self.total_payments = total_payments
        
        # Calculate balance
        self.balance_amount = self.total_charges - self.total_payments
        
        # Update payment status
        if self.total_payments <= 0:
            self.payment_status = "Pending"
        elif self.total_payments >= self.total_charges:
            if self.total_payments > self.total_charges:
                self.payment_status = "Overpaid"
            else:
                self.payment_status = "Paid"
        else:
            self.payment_status = "Partial"
    
    def on_submit(self):
        """Actions when reservation is submitted"""
        self.status = "Confirmed"
        
        # Send confirmation notification
        self.send_confirmation_notification()
    
    def on_cancel(self):
        """Actions when reservation is cancelled"""
        self.status = "Cancelled"
    
    def send_confirmation_notification(self):
        """Send confirmation notification to organizer"""
        if self.email:
            try:
                # Create email notification
                subject = f"Meeting Room Reservation Confirmed - {self.meeting_title}"
                message = f"""
                Dear {self.organizer_name},
                
                Your meeting room reservation has been confirmed.
                
                Reservation Details:
                - Reservation ID: {self.name}
                - Meeting Title: {self.meeting_title}
                - Room: {self.meeting_room}
                - Date & Time: {frappe.format(self.start_datetime, {"fieldtype": "Datetime"})} to {frappe.format(self.end_datetime, {"fieldtype": "Datetime"})}
                - Duration: {self.duration_hours} hours
                - Number of Persons: {self.number_of_persons}
                - Total Amount: {frappe.format(self.total_amount, {"fieldtype": "Currency"})}
                
                Thank you for choosing our facilities.
                
                Best regards,
                Hotel Management Team
                """
                
                frappe.sendmail(
                    recipients=[self.email],
                    subject=subject,
                    message=message,
                    delayed=False
                )
                
            except Exception as e:
                frappe.log_error(
                    title="Meeting Room Reservation Email Error",
                    message=f"Failed to send confirmation email for {self.name}: {str(e)}"
                )
    
    def mark_in_progress(self):
        """Mark reservation as in progress"""
        self.status = "In Progress"
        self.save()
        frappe.msgprint(_("Meeting marked as In Progress"))
    
    def mark_completed(self):
        """Mark reservation as completed"""
        self.status = "Completed"
        self.save()
        frappe.msgprint(_("Meeting marked as Completed"))
    
    def mark_no_show(self):
        """Mark reservation as no show"""
        self.status = "No Show"
        self.save()
        frappe.msgprint(_("Meeting marked as No Show"))


@frappe.whitelist()
def get_room_availability(meeting_room, start_datetime, end_datetime, exclude_reservation=None):
    """Check room availability for given time period"""
    conditions = [
        "meeting_room = %(meeting_room)s",
        "start_datetime < %(end_datetime)s",
        "end_datetime > %(start_datetime)s",
        "docstatus = 1",
        "status NOT IN ('Cancelled', 'No Show')"
    ]
    
    values = {
        "meeting_room": meeting_room,
        "start_datetime": start_datetime,
        "end_datetime": end_datetime
    }
    
    if exclude_reservation:
        conditions.append("name != %(exclude_reservation)s")
        values["exclude_reservation"] = exclude_reservation
    
    conflicts = frappe.db.sql("""
        SELECT name, meeting_title, organizer_name, start_datetime, end_datetime
        FROM `tabMeeting Room Reservation`
        WHERE {conditions}
    """.format(conditions=" AND ".join(conditions)), values, as_dict=1)
    
    return {
        "available": len(conflicts) == 0,
        "conflicts": conflicts
    }


@frappe.whitelist()
def get_meeting_rooms():
    """Get list of meeting rooms"""
    rooms = frappe.db.sql("""
        SELECT r.name, r.room_name, r.rate, r.capacity
        FROM `tabRoom` r
        WHERE r.is_meeting_room = 1
        ORDER BY r.room_name
    """, as_dict=1)
    
    return rooms


@frappe.whitelist()
def add_charge(reservation_name, charge_type, description, quantity, rate, remarks=None):
    """Add charge to meeting room reservation"""
    try:
        doc = frappe.get_doc("Meeting Room Reservation", reservation_name)
        
        amount = float(quantity) * float(rate)
        
        doc.append("charges_table", {
            "charge_type": charge_type,
            "description": description,
            "charge_date": frappe.utils.today(),
            "quantity": float(quantity),
            "rate": float(rate),
            "amount": amount,
            "remarks": remarks
        })
        
        doc.save()
        
        return {
            "status": "success",
            "message": f"Charge added successfully. Amount: {frappe.format(amount, {'fieldtype': 'Currency'})}"
        }
        
    except Exception as e:
        frappe.log_error(
            title="Add Charge Error",
            message=f"Error adding charge to {reservation_name}: {str(e)}"
        )
        return {
            "status": "error",
            "message": str(e)
        }


@frappe.whitelist()
def add_payment(reservation_name, payment_method, amount, reference_no=None, remarks=None):
    """Add payment to meeting room reservation"""
    try:
        doc = frappe.get_doc("Meeting Room Reservation", reservation_name)
        
        doc.append("payments_table", {
            "payment_date": frappe.utils.today(),
            "payment_method": payment_method,
            "reference_no": reference_no,
            "amount": float(amount),
            "payment_status": "Received",
            "received_by": frappe.session.user,
            "remarks": remarks
        })
        
        doc.save()
        
        return {
            "status": "success",
            "message": f"Payment added successfully. Amount: {frappe.format(float(amount), {'fieldtype': 'Currency'})}"
        }
        
    except Exception as e:
        frappe.log_error(
            title="Add Payment Error",
            message=f"Error adding payment to {reservation_name}: {str(e)}"
        )
        return {
            "status": "error",
            "message": str(e)
        }


@frappe.whitelist()
def log_arrival(reservation_name, attendee_name, attendee_type="Participant", company=None, id_verified=0, access_card_issued=0, notes=None):
    """Log attendee arrival - Creates a standalone log entry"""
    try:
        # Create a standalone arrival log entry in a custom table or log
        arrival_log = {
            "reservation_name": reservation_name,
            "attendee_name": attendee_name,
            "attendee_type": attendee_type,
            "company": company,
            "arrival_time": frappe.utils.now(),
            "id_verified": int(id_verified),
            "access_card_issued": int(access_card_issued),
            "logged_by": frappe.session.user,
            "notes": notes
        }
        
        # Log to system log or create a separate table for arrival logs
        frappe.log_error(
            title="Meeting Room Arrival",
            message=f"Arrival logged: {frappe.as_json(arrival_log)}"
        )
        
        return {
            "status": "success",
            "message": f"Arrival logged for {attendee_name}"
        }
        
    except Exception as e:
        frappe.log_error(
            title="Log Arrival Error",
            message=f"Error logging arrival for {reservation_name}: {str(e)}"
        )
        return {
            "status": "error",
            "message": str(e)
        }