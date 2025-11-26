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
            "options": "Guest Payment",
            "width": 120
        },
        {
            "label": _("Payment Date"),
            "fieldname": "payment_date",
            "fieldtype": "Datetime",
            "width": 150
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
            "label": _("Amount"),
            "fieldname": "amount",
            "fieldtype": "Currency",
            "width": 120
        },
        {
            "label": _("Currency"),
            "fieldname": "currency",
            "fieldtype": "Link",
            "options": "Currency",
            "width": 80
        },
        {
            "label": _("Mode of Payment"),
            "fieldname": "mode_of_payment",
            "fieldtype": "Link",
            "options": "Mode of Payment",
            "width": 150
        },
        {
            "label": _("Reference No"),
            "fieldname": "reference_no",
            "fieldtype": "Data",
            "width": 120
        },
        {
            "label": _("Status"),
            "fieldname": "status",
            "fieldtype": "Select",
            "width": 100
        },
        {
            "label": _("Arrival Log"),
            "fieldname": "arrival_log",
            "fieldtype": "Link",
            "options": "Arrival Logs",
            "width": 120
        },
        {
            "label": _("Reservation"),
            "fieldname": "reservation",
            "fieldtype": "Link",
            "options": "Room Reservation",
            "width": 120
        }
    ]

def get_data(filters):
    conditions = ""
    if filters:
        if filters.get("name"):
            conditions += f" AND gp.name = '{filters.get('name')}'"
        if filters.get("guest_name"):
            conditions += f" AND gp.guest_name LIKE '%{filters.get('guest_name')}%'"
        if filters.get("room"):
            conditions += f" AND gp.room = '{filters.get('room')}'"
        if filters.get("status"):
            conditions += f" AND gp.status = '{filters.get('status')}'"
        if filters.get("mode_of_payment"):
            conditions += f" AND gp.mode_of_payment = '{filters.get('mode_of_payment')}'"
        if filters.get("from_date") and filters.get("to_date"):
            conditions += f" AND gp.payment_date BETWEEN '{filters.get('from_date')}' AND '{filters.get('to_date')}'"
    
    data = frappe.db.sql("""
        SELECT 
            gp.name,
            gp.payment_date,
            gp.guest_name,
            gp.room,
            gp.amount,
            gp.currency,
            gp.mode_of_payment,
            gp.reference_no,
            gp.status,
            gp.arrival_log,
            gp.reservation
        FROM 
            `tabGuest Payment` gp
        WHERE 
            gp.docstatus = 1 {conditions}
        ORDER BY 
            gp.payment_date DESC
    """.format(conditions=conditions), as_dict=1)
    
    return data
