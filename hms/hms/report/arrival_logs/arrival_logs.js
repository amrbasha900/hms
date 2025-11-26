// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.query_reports["Arrival Logs"] = {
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
            "fieldname": "status",
            "label": __("Status"),
            "fieldtype": "Select",
            "options": "\nPending\nCheck-In\nCheck-Out\nCancelled"
        },
        {
            "fieldname": "booking_source",
            "label": __("Booking Source"),
            "fieldtype": "Select",
            "options": "\nWalk-in\nWebsite\nPhone\nEmail"
        },
        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.get_today()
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
    },
    
    "formatter": function(value, row, column, data, default_formatter) {
        value = default_formatter(value, row, column, data);
        
        if (column.fieldname == "check_in_button") {
            // Check if arrival date is today and status is not already Check-In
            let today = frappe.datetime.get_today();
            let arrivalDate = data.arrival_date ? frappe.datetime.str_to_obj(data.arrival_date).toDateString() : null;
            let todayObj = frappe.datetime.str_to_obj(today).toDateString();
            
            if (data && data.status !== "Check-In" && data.status !== "Cancelled" && arrivalDate === todayObj) {
                value = `<button class="btn btn-xs btn-primary check-in-btn" data-name="${data.name}">Check-In</button>`;
            } else if (data && data.status === "Check-In") {
                value = `<span class="text-muted">Already Checked-In</span>`;
            } else if (data && data.status === "Cancelled") {
                value = `<span class="text-muted">Cancelled</span>`;
            } else if (arrivalDate !== todayObj) {
                value = `<span class="text-muted">Not Today's Arrival</span>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "update_button") {
            value = `<button class="btn btn-xs btn-info update-btn" data-name="${data.name}">Update</button>`;
        }
        
        if (column.fieldname == "cancel_button") {
            if (data && data.status !== "Cancelled" && data.status !== "Check-Out") {
                value = `<button class="btn btn-xs btn-danger cancel-btn" data-name="${data.name}">Cancel</button>`;
            } else if (data && data.status === "Cancelled") {
                value = `<span class="text-muted">Cancelled</span>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "move_button") {
            if (data && data.status !== "Cancelled" && data.status !== "Check-Out") {
                value = `<button class="btn btn-xs btn-warning move-btn" data-name="${data.name}">Move Room</button>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        // Add highlight for group reservations
        if (column.fieldname == "source_reference" && data.source_reference) {
            value = `<span class="text-primary"><strong>${data.source_reference}</strong></span>`;
        }
        
        return value;
    },
    
    after_datatable_render: function(datatable_obj) {
        $(datatable_obj.wrapper).find(".check-in-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_check_in(docName);
        });
        
        $(datatable_obj.wrapper).find(".update-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_update(docName);
        });
        
        $(datatable_obj.wrapper).find(".cancel-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_cancel(docName);
        });
        
        $(datatable_obj.wrapper).find(".move-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_move_room(docName);
        });
    }
};

function handle_check_in(docName) {
    frappe.confirm(
        'Are you sure you want to check-in this guest?',
        function() {
            frappe.call({
                method: 'frappe.client.set_value',
                args: {
                    doctype: 'Room Reservation',
                    name: docName,
                    fieldname: {
                        'status': 'Check-In'
                    }
                },
                callback: function(r) {
                    if (r.message) {
                        frappe.show_alert({
                            message: __('Guest checked in successfully'),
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

function handle_cancel(docName) {
    let dialog = new frappe.ui.Dialog({
        title: __('Cancel Reservation'),
        fields: [
            {
                label: __('Cancellation Reason'),
                fieldname: 'cancel_reason',
                fieldtype: 'Small Text',
                reqd: 1,
                description: __('Please provide a reason for cancelling this reservation')
            }
        ],
        primary_action_label: __('Cancel Reservation'),
        primary_action(values) {
            // First set the cancel reason, then cancel the document
            frappe.call({
                method: 'frappe.client.set_value',
                args: {
                    doctype: 'Room Reservation',
                    name: docName,
                    fieldname: 'cancel_reason',
                    value: values.cancel_reason
                },
                callback: function(r) {
                    if (r.message) {
                        // Now cancel the document (sets docstatus to 2)
                        frappe.call({
                            method: 'frappe.client.set_value',
                            args: {
                                doctype: 'Room Reservation',
                                name: docName,
                                fieldname: {
                                    'status': "Cancelled",
                                }
                            },
                            callback: function(r) {
                                if (r.message) {
                                    frappe.show_alert({
                                        message: __('Room Cancelled successfully'),
                                        indicator: 'blue'
                                    });
                                    dialog.hide();
                                    frappe.query_report.refresh();
                                }
                            }
                        });
                        frappe.call({
                            method: 'frappe.client.cancel',
                            args: {
                                doctype: 'Room Reservation',
                                name: docName
                            },
                            callback: function(r) {
                                if (r.message) {
                                    frappe.show_alert({
                                        message: __('Reservation cancelled successfully'),
                                        indicator: 'orange'
                                    });
                                    dialog.hide();
                                    frappe.query_report.refresh();
                                }
                            }
                        });
                        
                    }
                }
            });
        }
    });
    
    dialog.show();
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
                    title: __('Move to Different Room'),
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
                            
                            onchange: function() {
                                let room_type = dialog.get_value('new_room_type');
                                if (room_type) {
                                    dialog.set_df_property('new_room', 'get_query', function() {
                                        return {
                                            filters: {
                                                'room_type': room_type,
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
                                        'room_type': current_room_type,
                                    }
                                };
                            }
                        },
                        {
                            label: __('Reason for Room Change'),
                            fieldname: 'move_reason',
                            fieldtype: 'Small Text',
                            reqd: 1,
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
                                        message: __('Room moved successfully from {0} to {1}', [current_room, values.new_room]),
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