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
            "options": "Meeting Room Reservation",
            "width": 120
        },
        {
            "label": _("Meeting Title"),
            "fieldname": "meeting_title",
            "fieldtype": "Data",
            "width": 200
        },
        {
            "label": _("Organizer"),
            "fieldname": "organizer_name",
            "fieldtype": "Data",
            "width": 150
        },
        {
            "label": _("Meeting Room"),
            "fieldname": "meeting_room",
            "fieldtype": "Link",
            "options": "Room",
            "width": 120
        },
        {
            "label": _("Room Type"),
            "fieldname": "room_type",
            "fieldtype": "Link",
            "options": "Room Type",
            "width": 120
        },
        {
            "label": _("Start DateTime"),
            "fieldname": "start_datetime",
            "fieldtype": "Datetime",
            "width": 150
        },
        {
            "label": _("End DateTime"),
            "fieldname": "end_datetime",
            "fieldtype": "Datetime",
            "width": 150
        },
        {
            "label": _("Duration (Hrs)"),
            "fieldname": "duration_hours",
            "fieldtype": "Float",
            "width": 100,
            "precision": 2
        },
        {
            "label": _("Persons"),
            "fieldname": "number_of_persons",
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
            "label": _("Meeting Type"),
            "fieldname": "meeting_type",
            "fieldtype": "Select",
            "width": 120
        },
        {
            "label": _("Priority"),
            "fieldname": "priority",
            "fieldtype": "Select",
            "width": 80
        },
        {
            "label": _("Start Meeting"),
            "fieldname": "start_button",
            "fieldtype": "Button",
            "width": 100
        },
        {
            "label": _("Complete"),
            "fieldname": "complete_button",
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
            "label": _("Change Room"),
            "fieldname": "change_room_button",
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
            conditions += f" AND mrr.name = '{filters.get('name')}'"
        if filters.get("organizer_name"):
            conditions += f" AND mrr.organizer_name LIKE '%{filters.get('organizer_name')}%'"
        if filters.get("meeting_room"):
            conditions += f" AND mrr.meeting_room = '{filters.get('meeting_room')}'"
        if filters.get("room_type"):
            conditions += f" AND mrr.room_type = '{filters.get('room_type')}'"
        if filters.get("status"):
            conditions += f" AND mrr.status = '{filters.get('status')}'"
        if filters.get("meeting_type"):
            conditions += f" AND mrr.meeting_type = '{filters.get('meeting_type')}'"
        if filters.get("priority"):
            conditions += f" AND mrr.priority = '{filters.get('priority')}'"
        if filters.get("customer"):
            conditions += f" AND mrr.customer = '{filters.get('customer')}'"
        if filters.get("from_date") and filters.get("to_date"):
            # Convert dates to include full day range for datetime comparison
            from_datetime = f"{filters.get('from_date')} 00:00:00"
            to_datetime = f"{filters.get('to_date')} 23:59:59"
            conditions += f" AND mrr.start_datetime BETWEEN '{from_datetime}' AND '{to_datetime}'"
        elif filters.get("from_date"):
            from_datetime = f"{filters.get('from_date')} 00:00:00"
            to_datetime = f"{filters.get('from_date')} 23:59:59"
            conditions += f" AND mrr.start_datetime BETWEEN '{from_datetime}' AND '{to_datetime}'"
    
    data = frappe.db.sql("""
        SELECT 
            mrr.name,
            mrr.meeting_title,
            mrr.organizer_name,
            mrr.meeting_room,
            mrr.room_type,
            mrr.start_datetime,
            mrr.end_datetime,
            mrr.duration_hours,
            mrr.number_of_persons,
            mrr.total_amount,
            mrr.status,
            mrr.meeting_type,
            mrr.priority,
            'Start Meeting' as start_button,
            'Complete' as complete_button,
            'Cancel' as cancel_button,
            'Change Room' as change_room_button,
            'Update' as update_button
        FROM 
            `tabMeeting Room Reservation` mrr
        WHERE 
            mrr.docstatus IN (1,2) {conditions}
        ORDER BY 
            mrr.start_datetime DESC
    """.format(conditions=conditions), as_dict=1)
    
    return data