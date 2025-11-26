// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.query_reports["Guest Payment"] = {
    "filters": [
        {
            "fieldname": "name",
            "label": __("Payment ID"),
            "fieldtype": "Link",
            "options": "Guest Payment"
        },
        {
            "fieldname": "guest_name",
            "label": __("Guest Name"),
            "fieldtype": "Data"
        },
        {
            "fieldname": "room",
            "label": __("Room"),
            "fieldtype": "Link",
            "options": "Room"
        },
        {
            "fieldname": "status",
            "label": __("Status"),
            "fieldtype": "Select",
            "options": "\nCompleted\nPending\nCancelled"
        },
        {
            "fieldname": "mode_of_payment",
            "label": __("Mode of Payment"),
            "fieldtype": "Link",
            "options": "Mode of Payment"
        },
        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_months(frappe.datetime.get_today(), -1)
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.get_today()
        }
    ],
    
    onload: function(report) {
        report.page.add_inner_button(__("Refresh"), function() {
            report.refresh();
        });
        
        report.page.add_inner_button(__("New Payment"), function() {
            frappe.new_doc("Guest Payment");
        });
    }
}