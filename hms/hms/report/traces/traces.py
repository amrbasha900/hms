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
            "label": _("Date"),
            "fieldname": "date",
            "fieldtype": "Date",
            "width": 120
        },
        {
            "label": _("Trace Type"),
            "fieldname": "trace_type",
            "fieldtype": "Select",
            "width": 120
        },
        {
            "label": _("Status"),
            "fieldname": "status",
            "fieldtype": "Select",
            "width": 100
        },
        {
            "label": _("Confirmation No"),
            "fieldname": "reservation_reference",
            "fieldtype": "Link",
            "options": "Room Reservation",
            "width": 150
        },
        {
            "label": _("Guest Name"),
            "fieldname": "guest_name",
            "fieldtype": "Data",
            "width": 150
        },
        {
            "label": _("Customer"),
            "fieldname": "customer",
            "fieldtype": "Link",
            "options": "Customer",
            "width": 120
        },
        {
            "label": _("Source Reference"),
            "fieldname": "source_reference",
            "fieldtype": "Link",
            "options": "Group Reservation",
            "width": 140
        },
        {
            "label": _("Description"),
            "fieldname": "description",
            "fieldtype": "Small Text",
            "width": 300
        }
    ]

def get_data(filters):
    conditions = ""
    if filters:
        if filters.get("trace_type"):
            conditions += f" AND rt.trace_type = '{filters.get('trace_type')}'"
        if filters.get("status"):
            conditions += f" AND rt.status = '{filters.get('status')}'"
        if filters.get("reservation_reference"):
            conditions += f" AND rt.parent = '{filters.get('reservation_reference')}'"
        if filters.get("guest_name"):
            conditions += f" AND rr.guest_name LIKE '%{filters.get('guest_name')}%'"
        if filters.get("customer"):
            conditions += f" AND rr.customer = '{filters.get('customer')}'"
        if filters.get("source_reference"):
            conditions += f" AND rr.source_reference = '{filters.get('source_reference')}'"
        if filters.get("from_date") and filters.get("to_date"):
            # Use DATE() function to ignore time component
            conditions += f" AND DATE(rt.date) BETWEEN '{filters.get('from_date')}' AND '{filters.get('to_date')}'"
        elif filters.get("from_date"):
            conditions += f" AND DATE(rt.date) = '{filters.get('from_date')}'"
    
    data = frappe.db.sql("""
        SELECT 
            DATE(rt.date) as date,
            rt.trace_type,
            rt.status,
            rt.parent as reservation_reference,
            rr.guest_name,
            rr.customer,
            rr.source_reference,
            rt.description
        FROM 
            `tabRoom Reservation Traces` rt
        LEFT JOIN 
            `tabRoom Reservation` rr ON rt.parent = rr.name
        WHERE 
            1=1 {conditions}
        ORDER BY 
            rt.date DESC
    """.format(conditions=conditions), as_dict=1)
    
    return data