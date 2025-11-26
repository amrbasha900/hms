// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.query_reports["Due Out"] = {
    "filters": [
        {
            "fieldname": "name",
            "label": __("Room Reservation ID"),
            "fieldtype": "Link",
            "options": "Room Reservation"
        },
        {
            "fieldname": "source_reference",
            "label": __("Group Reservation"),
            "fieldtype": "Link",
            "options": "Group Reservation"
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
            "fieldname": "room_type",
            "label": __("Room Type"),
            "fieldtype": "Link",
            "options": "Room Type"
        },
        {
            "fieldname": "booking_source",
            "label": __("Booking Source"),
            "fieldtype": "Select",
            "options": "\nWalk-in\nWebsite\nPhone\nEmail"
        },
        {
            "fieldname": "days_overdue",
            "label": __("Minimum Days Overdue"),
            "fieldtype": "Int",
            "default": 1,
            "description": __("Show reservations overdue by at least this many days")
        }
    ],
    
    onload: function(report) {
        report.page.add_inner_button(__("Refresh"), function() {
            report.refresh();
        });
        
        // Add warning message about overdue checkouts
        report.page.set_primary_action(__("Check All Overdue"), function() {
            frappe.confirm(
                __('This will check-out all overdue reservations. Are you sure?'),
                function() {
                    handle_bulk_checkout();
                }
            );
        });
    },
    
    "formatter": function(value, row, column, data, default_formatter) {
        value = default_formatter(value, row, column, data);
        
        // Apply rose/red background color to entire row for overdue reservations
        if (data && data.days_overdue > 0) {
            // Add CSS class for styling overdue rows
            if (!row.classList.contains('overdue-row')) {
                row.classList.add('overdue-row');
                row.style.backgroundColor = '#ffe6e6'; // Light rose color
                row.style.borderLeft = '4px solid #dc3545'; // Red border accent
            }
        }
        
        if (column.fieldname == "check_out_button") {
            if (data && data.status === "Check-In") {
                value = `<button class="btn btn-xs btn-danger check-out-btn" data-name="${data.name}">Check-Out Now</button>`;
            } else if (data && data.status === "Check-Out") {
                value = `<span class="text-muted">Already Checked-Out</span>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "move_button") {
            if (data && data.status === "Check-In") {
                value = `<button class="btn btn-xs btn-warning move-btn" data-name="${data.name}">Move Room</button>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "update_button") {
            value = `<button class="btn btn-xs btn-info update-btn" data-name="${data.name}">Update</button>`;
        }
        
        // Highlight days overdue with red color
        if (column.fieldname == "days_overdue" && data.days_overdue > 0) {
            value = `<span class="text-danger"><strong>${data.days_overdue} days</strong></span>`;
        }
        
        // Highlight departure date in red for overdue
        if (column.fieldname == "departure_date" && data.days_overdue > 0) {
            value = `<span class="text-danger"><strong>${value}</strong></span>`;
        }
        
        // Add highlight for group reservations
        if (column.fieldname == "source_reference" && data.source_reference) {
            value = `<span class="text-primary"><strong>${data.source_reference}</strong></span>`;
        }
        
        // Highlight guest name for overdue
        if (column.fieldname == "guest_name" && data.days_overdue > 0) {
            value = `<span class="text-danger"><strong>${value}</strong></span>`;
        }
        
        return value;
    },
    
    after_datatable_render: function(datatable_obj) {
        // Add custom CSS for overdue rows
        const style = document.createElement('style');
        style.textContent = `
            .overdue-row:hover {
                background-color: #ffcccc !important;
            }
            .overdue-row td {
                font-weight: 500;
            }
        `;
        document.head.appendChild(style);
        
        $(datatable_obj.wrapper).find(".check-out-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_check_out(docName);
        });
        
        $(datatable_obj.wrapper).find(".move-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_move_room(docName);
        });
        
        $(datatable_obj.wrapper).find(".update-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_update(docName);
        });
        
        // Show total count of overdue reservations
        const totalRows = datatable_obj.data.length;
        if (totalRows > 0) {
            frappe.show_alert({
                message: __('Found {0} overdue reservation(s) that should have checked out', [totalRows]),
                indicator: 'red'
            });
        }
    }
};

function handle_check_out(docName) {
    frappe.confirm(
        __('This guest is overdue for checkout. Proceed with checkout?'),
        function() {
            frappe.call({
                method: 'frappe.client.set_value',
                args: {
                    doctype: 'Room Reservation',
                    name: docName,
                    fieldname: {
                        'status': 'Check-Out',
                        'checkout_notes': 'Late checkout processed via Due Out report'
                    }
                },
                callback: function(r) {
                    if (r.message) {
                        frappe.show_alert({
                            message: __('Overdue guest checked out successfully'),
                            indicator: 'green'
                        });
                        frappe.query_report.refresh();
                    }
                }
            });
        }
    );
}

function handle_update(docName) {
    frappe.set_route('Form', 'Room Reservation', docName);
}

function handle_move_room(docName) {
    // First get current room details
    frappe.call({
        method: 'frappe.client.get',
        args: {
            doctype: 'Room Reservation',
            name: docName
        },
        callback: function(r) {
            if (r.message) {
                let current_room = r.message.room;
                let current_room_type = r.message.room_type;
                
                let dialog = new frappe.ui.Dialog({
                    title: __('Move Overdue Guest to Different Room'),
                    fields: [
                        {
                            label: __('Current Room'),
                            fieldname: 'current_room',
                            fieldtype: 'Data',
                            read_only: 1,
                            default: current_room
                        },
                        {
                            label: __('New Room Type'),
                            fieldname: 'new_room_type',
                            fieldtype: 'Link',
                            options: 'Room Type',
                            reqd: 1,
                            default: current_room_type,
                            get_query: function() {
                                return {
                                    filters: {
                                        'disabled': 0
                                    }
                                };
                            },
                            onchange: function() {
                                let room_type = dialog.get_value('new_room_type');
                                if (room_type) {
                                    dialog.set_df_property('new_room', 'get_query', function() {
                                        return {
                                            filters: {
                                                'room_type': room_type
                                            }
                                        };
                                    });
                                    dialog.fields_dict.new_room.refresh();
                                }
                            }
                        },
                        {
                            label: __('New Room'),
                            fieldname: 'new_room',
                            fieldtype: 'Link',
                            options: 'Room',
                            reqd: 1,
                            get_query: function() {
                                return {
                                    filters: {
                                        'room_type': current_room_type
                                    }
                                };
                            }
                        },
                        {
                            label: __('Reason for Room Change'),
                            fieldname: 'move_reason',
                            fieldtype: 'Small Text',
                            reqd: 1,
                            default: 'Guest overstayed - moved to accommodate new arrival',
                            description: __('Please provide a reason for moving to a different room')
                        }
                    ],
                    primary_action_label: __('Move Room'),
                    primary_action(values) {
                        if (values.new_room === current_room) {
                            frappe.msgprint(__('Please select a different room'));
                            return;
                        }
                        
                        frappe.call({
                            method: 'frappe.client.set_value',
                            args: {
                                doctype: 'Room Reservation',
                                name: docName,
                                fieldname: {
                                    'room': values.new_room,
                                    'room_type': values.new_room_type,
                                    'move_reason': values.move_reason
                                }
                            },
                            callback: function(r) {
                                if (r.message) {
                                    frappe.show_alert({
                                        message: __('Overdue guest moved successfully from {0} to {1}', [current_room, values.new_room]),
                                        indicator: 'blue'
                                    });
                                    dialog.hide();
                                    frappe.query_report.refresh();
                                }
                            }
                        });
                    }
                });
                
                dialog.show();
            }
        }
    });
}

function handle_bulk_checkout() {
    frappe.call({
        method: 'frappe.client.get_list',
        args: {
            doctype: 'Room Reservation',
            filters: {
                'status': 'Check-In',
                'departure_date': ['<', frappe.datetime.now_datetime()]
            },
            fields: ['name', 'guest_name', 'room']
        },
        callback: function(r) {
            if (r.message && r.message.length > 0) {
                let promises = [];
                r.message.forEach(function(reservation) {
                    promises.push(
                        frappe.call({
                            method: 'frappe.client.set_value',
                            args: {
                                doctype: 'Room Reservation',
                                name: reservation.name,
                                fieldname: {
                                    'status': 'Check-Out',
                                    'checkout_notes': 'Bulk checkout via Due Out report'
                                }
                            }
                        })
                    );
                });
                
                Promise.all(promises).then(function() {
                    frappe.show_alert({
                        message: __('Successfully checked out {0} overdue reservations', [r.message.length]),
                        indicator: 'green'
                    });
                    frappe.query_report.refresh();
                });
            } else {
                frappe.msgprint(__('No overdue reservations found'));
            }
        }
    });
}
