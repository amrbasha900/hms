# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe import _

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
            "label": _("Status"),
            "fieldname": "status",
            "fieldtype": "Select",
            "width": 100
        },
        {
            "label": _("Booking Source"),
            "fieldname": "booking_source",
            "fieldtype": "Select",
            "width": 120
        },
        {
            "label": _("Check-In"),
            "fieldname": "check_in_button",
            "fieldtype": "Button",
            "width": 100
        },
        {
            "label": _("Cancel"),
            "fieldname": "cancel_button",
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
        if filters.get("status"):
            conditions += f" AND rr.status = '{filters.get('status')}'"
        if filters.get("booking_source"):
            conditions += f" AND rr.booking_source = '{filters.get('booking_source')}'"
        if filters.get("source_reference"):
            conditions += f" AND rr.source_reference = '{filters.get('source_reference')}'"
        if filters.get("from_date") and filters.get("to_date"):
            # Convert dates to include full day range for datetime comparison
            from_datetime = f"{filters.get('from_date')} 00:00:00"
            to_datetime = f"{filters.get('to_date')} 23:59:59"
            conditions += f" AND rr.arrival_date BETWEEN '{from_datetime}' AND '{to_datetime}'"
        elif filters.get("from_date"):
            from_datetime = f"{filters.get('from_date')} 00:00:00"
            to_datetime = f"{filters.get('from_date')} 23:59:59"
            conditions += f" AND rr.arrival_date BETWEEN '{from_datetime}' AND '{to_datetime}'"
    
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
            rr.status,
            rr.booking_source,
            'Check-In' as check_in_button,
            'Cancel' as cancel_button,
            'Move Room' as move_button,
            'Update' as update_button
        FROM 
            `tabRoom Reservation` rr
        WHERE 
            rr.docstatus IN (1,2) {conditions}
        ORDER BY 
            rr.arrival_date DESC
    """.format(conditions=conditions), as_dict=1)
    
    return data