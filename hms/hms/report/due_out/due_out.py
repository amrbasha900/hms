# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from datetime import datetime

def execute(filters=None):
    columns = get_columns()
    data = get_data(filters)
    return columns, data

def get_columns():
    return [
        {
            "label": _("ID"),
            "fieldname": "name",
            "fieldtype": "Link",
            "options": "Room Reservation",
            "width": 120
        },
        {
            "label": _("Group Reservation"),
            "fieldname": "source_reference",
            "fieldtype": "Link",
            "options": "Group Reservation",
            "width": 140
        },
        {
            "label": _("Guest Name"),
            "fieldname": "guest_name",
            "fieldtype": "Data",
            "width": 150
        },
        {
            "label": _("Room"),
            "fieldname": "room",
            "fieldtype": "Link",
            "options": "Room",
            "width": 100
        },
        {
            "label": _("Room Type"),
            "fieldname": "room_type",
            "fieldtype": "Link",
            "options": "Room Type",
            "width": 120
        },
        {
            "label": _("Arrival Date"),
            "fieldname": "arrival_date",
            "fieldtype": "Datetime",
            "width": 150
        },
        {
            "label": _("Departure Date"),
            "fieldname": "departure_date",
            "fieldtype": "Datetime",
            "width": 150
        },
        {
            "label": _("Days Overdue"),
            "fieldname": "days_overdue",
            "fieldtype": "Int",
            "width": 100
        },
        {
            "label": _("Nights"),
            "fieldname": "number_of_nights",
            "fieldtype": "Int",
            "width": 80
        },
        {
            "label": _("Amount"),
            "fieldname": "total_amount",
            "fieldtype": "Currency",
            "width": 120
        },
        {
            "label": _("Phone"),
            "fieldname": "phone",
            "fieldtype": "Data",
            "width": 120
        },
        {
            "label": _("Email"),
            "fieldname": "email",
            "fieldtype": "Data",
            "width": 150
        },
        {
            "label": _("Booking Source"),
            "fieldname": "booking_source",
            "fieldtype": "Select",
            "width": 120
        },
        {
            "label": _("Check-Out"),
            "fieldname": "check_out_button",
            "fieldtype": "Button",
            "width": 100
        },
        {
            "label": _("Move Room"),
            "fieldname": "move_button",
            "fieldtype": "Button",
            "width": 100
        },
        {
            "label": _("Update"),
            "fieldname": "update_button",
            "fieldtype": "Button",
            "width": 100
        }
    ]

def get_data(filters):
    conditions = ""
    if filters:
        if filters.get("name"):
            conditions += f" AND rr.name = '{filters.get('name')}'"
        if filters.get("guest_name"):
            conditions += f" AND rr.guest_name LIKE '%{filters.get('guest_name')}%'"
        if filters.get("room"):
            conditions += f" AND rr.room = '{filters.get('room')}'"
        if filters.get("room_type"):
            conditions += f" AND rr.room_type = '{filters.get('room_type')}'"
        if filters.get("booking_source"):
            conditions += f" AND rr.booking_source = '{filters.get('booking_source')}'"
        if filters.get("source_reference"):
            conditions += f" AND rr.source_reference = '{filters.get('source_reference')}'"
        if filters.get("days_overdue"):
            # Filter by number of days overdue
            days_overdue = int(filters.get("days_overdue"))
            conditions += f" AND DATEDIFF(NOW(), rr.departure_date) >= {days_overdue}"
    
    # Main condition: departure date is before current date/time and status is still Check-In
    current_datetime = datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    
    data = frappe.db.sql("""
        SELECT 
            rr.name,
            rr.source_reference,
            rr.guest_name,
            rr.room,
            rr.room_type,
            rr.arrival_date,
            rr.departure_date,
            rr.number_of_nights,
            rr.total_amount,
            rr.phone,
            rr.email,
            rr.booking_source,
            rr.status,
            DATEDIFF(NOW(), rr.departure_date) as days_overdue,
            'Check-Out' as check_out_button,
            'Move Room' as move_button,
            'Update' as update_button
        FROM 
            `tabRoom Reservation` rr
        WHERE 
            rr.docstatus = 1 
            AND rr.status = 'Check-In'
            AND rr.departure_date < '{current_datetime}' {conditions}
        ORDER BY 
            rr.departure_date ASC, days_overdue DESC
    """.format(current_datetime=current_datetime, conditions=conditions), as_dict=1)
    
    return data