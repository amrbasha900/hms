// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.query_reports["Traces"] = {
    "filters": [
        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_months(frappe.datetime.get_today(), -1),
            "reqd": 0
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.get_today(),
            "reqd": 0
        },
        {
            "fieldname": "trace_type",
            "label": __("Trace Type"),
            "fieldtype": "Select",
            "options": "\nLimousine\nHousekeeping\nFood and Beverage\nMeeting Room\nOther"
        },
        {
            "fieldname": "status",
            "label": __("Status"),
            "fieldtype": "Select",
            "options": "\nPending\nResolved"
        },
        {
            "fieldname": "reservation_reference",
            "label": __("Confirmation No"),
            "fieldtype": "Link",
            "options": "Room Reservation"
        },
        {
            "fieldname": "guest_name",
            "label": __("Guest Name"),
            "fieldtype": "Data"
        },
        {
            "fieldname": "customer",
            "label": __("Customer"),
            "fieldtype": "Link",
            "options": "Customer"
        },
        {
            "fieldname": "source_reference",
            "label": __("Source Reference"),
            "fieldtype": "Link",
            "options": "Group Reservation"
        }
    ],
    
    onload: function(report) {
        report.page.add_inner_button(__("Refresh"), function() {
            report.refresh();
        });
    },
    
    "formatter": function(value, row, column, data, default_formatter) {
        value = default_formatter(value, row, column, data);
        
        // Highlight trace type with different colors
        if (column.fieldname == "trace_type") {
            if (data.trace_type === "Limousine") {
                value = `<span class="indicator-pill blue">${data.trace_type}</span>`;
            } else if (data.trace_type === "Housekeeping") {
                value = `<span class="indicator-pill purple">${data.trace_type}</span>`;
            } else if (data.trace_type === "Food and Beverage") {
                value = `<span class="indicator-pill yellow">${data.trace_type}</span>`;
            } else if (data.trace_type === "Meeting Room") {
                value = `<span class="indicator-pill cyan">${data.trace_type}</span>`;
            } else if (data.trace_type === "Other") {
                value = `<span class="indicator-pill gray">${data.trace_type}</span>`;
            }
        }
        
        // Highlight status based on value
        if (column.fieldname == "status") {
            if (data.status === "Pending") {
                value = `<span class="indicator-pill orange">${data.status}</span>`;
            } else if (data.status === "Resolved") {
                value = `<span class="indicator-pill green">${data.status}</span>`;
            }
        }
        
        // Highlight source reference if it exists
        if (column.fieldname == "source_reference" && data.source_reference) {
            value = `<span class="text-primary"><strong>${data.source_reference}</strong></span>`;
        }
        
        // Make reservation reference clickable
        if (column.fieldname == "reservation_reference" && data.reservation_reference) {
            value = `<a href="/app/room-reservation/${data.reservation_reference}" target="_blank">${data.reservation_reference}</a>`;
        }
        
        return value;
    }
};