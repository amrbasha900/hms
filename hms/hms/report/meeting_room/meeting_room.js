// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt


frappe.query_reports["Meeting Room"] = {
    "filters": [
        {
            "fieldname": "name",
            "label": __("Meeting Room Reservation ID"),
            "fieldtype": "Link",
            "options": "Meeting Room Reservation"
        },
        {
            "fieldname": "organizer_name",
            "label": __("Organizer Name"),
            "fieldtype": "Data"
        },
        {
            "fieldname": "meeting_room",
            "label": __("Meeting Room"),
            "fieldtype": "Link",
            "options": "Room",
            "get_query": function() {
                return {
                    filters: {
                        "is_meeting_room": 1
                    }
                };
            }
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
            "options": "\nDraft\nConfirmed\nIn Progress\nCompleted\nCancelled\nNo Show"
        },
        {
            "fieldname": "meeting_type",
            "label": __("Meeting Type"),
            "fieldtype": "Select",
            "options": "\nBoard Meeting\nClient Meeting\nTeam Meeting\nTraining\nPresentation\nConference\nWorkshop\nInterview\nOther"
        },
        {
            "fieldname": "priority",
            "label": __("Priority"),
            "fieldtype": "Select",
            "options": "\nLow\nMedium\nHigh\nUrgent"
        },
        {
            "fieldname": "customer",
            "label": __("Customer"),
            "fieldtype": "Link",
            "options": "Customer"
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
        
        if (column.fieldname == "start_button") {
            // Check if meeting start time is today and status is Confirmed
            let today = frappe.datetime.get_today();
            let startDate = data.start_datetime ? frappe.datetime.str_to_obj(data.start_datetime).toDateString() : null;
            let todayObj = frappe.datetime.str_to_obj(today).toDateString();
            
            if (data && data.status === "Confirmed" && startDate === todayObj) {
                value = `<button class="btn btn-xs btn-success start-meeting-btn" data-name="${data.name}">Start Meeting</button>`;
            } else if (data && data.status === "In Progress") {
                value = `<span class="text-success">In Progress</span>`;
            } else if (data && data.status === "Completed") {
                value = `<span class="text-muted">Completed</span>`;
            } else if (data && data.status === "Cancelled") {
                value = `<span class="text-muted">Cancelled</span>`;
            } else if (startDate !== todayObj) {
                value = `<span class="text-muted">Not Today</span>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "complete_button") {
            if (data && data.status === "In Progress") {
                value = `<button class="btn btn-xs btn-primary complete-meeting-btn" data-name="${data.name}">Complete</button>`;
            } else if (data && data.status === "Completed") {
                value = `<span class="text-muted">Completed</span>`;
            } else if (data && data.status === "Cancelled") {
                value = `<span class="text-muted">Cancelled</span>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "update_button") {
            value = `<button class="btn btn-xs btn-info update-btn" data-name="${data.name}">Update</button>`;
        }
        
        if (column.fieldname == "cancel_button") {
            if (data && data.status !== "Cancelled" && data.status !== "Completed") {
                value = `<button class="btn btn-xs btn-danger cancel-btn" data-name="${data.name}">Cancel</button>`;
            } else if (data && data.status === "Cancelled") {
                value = `<span class="text-muted">Cancelled</span>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "change_room_button") {
            if (data && data.status !== "Cancelled" && data.status !== "Completed") {
                value = `<button class="btn btn-xs btn-warning change-room-btn" data-name="${data.name}">Change Room</button>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        // Color code status
        if (column.fieldname == "status") {
            if (data.status === "Confirmed") {
                value = `<span class="text-primary"><strong>${data.status}</strong></span>`;
            } else if (data.status === "In Progress") {
                value = `<span class="text-warning"><strong>${data.status}</strong></span>`;
            } else if (data.status === "Completed") {
                value = `<span class="text-success"><strong>${data.status}</strong></span>`;
            } else if (data.status === "Cancelled") {
                value = `<span class="text-danger"><strong>${data.status}</strong></span>`;
            } else if (data.status === "No Show") {
                value = `<span class="text-muted"><strong>${data.status}</strong></span>`;
            }
        }
        
        // Color code priority
        if (column.fieldname == "priority") {
            if (data.priority === "Urgent") {
                value = `<span class="text-danger"><strong>${data.priority}</strong></span>`;
            } else if (data.priority === "High") {
                value = `<span class="text-warning"><strong>${data.priority}</strong></span>`;
            } else if (data.priority === "Medium") {
                value = `<span class="text-primary">${data.priority}</span>`;
            } else if (data.priority === "Low") {
                value = `<span class="text-muted">${data.priority}</span>`;
            }
        }
        
        return value;
    },
    
    after_datatable_render: function(datatable_obj) {
        $(datatable_obj.wrapper).find(".start-meeting-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_start_meeting(docName);
        });
        
        $(datatable_obj.wrapper).find(".complete-meeting-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_complete_meeting(docName);
        });
        
        $(datatable_obj.wrapper).find(".update-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_update(docName);
        });
        
        $(datatable_obj.wrapper).find(".cancel-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_cancel(docName);
        });
        
        $(datatable_obj.wrapper).find(".change-room-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_change_room(docName);
        });
    }
};

function handle_start_meeting(docName) {
    frappe.confirm(
        'Are you sure you want to start this meeting?',
        function() {
            frappe.call({
                method: 'frappe.client.set_value',
                args: {
                    doctype: 'Meeting Room Reservation',
                    name: docName,
                    fieldname: {
                        'status': 'In Progress'
                    }
                },
                callback: function(r) {
                    if (r.message) {
                        frappe.show_alert({
                            message: __('Meeting started successfully'),
                            indicator: 'green'
                        });
                        frappe.query_report.refresh();
                    }
                }
            });
        }
    );
}

function handle_complete_meeting(docName) {
    frappe.confirm(
        'Are you sure you want to mark this meeting as completed?',
        function() {
            frappe.call({
                method: 'frappe.client.set_value',
                args: {
                    doctype: 'Meeting Room Reservation',
                    name: docName,
                    fieldname: {
                        'status': 'Completed'
                    }
                },
                callback: function(r) {
                    if (r.message) {
                        frappe.show_alert({
                            message: __('Meeting completed successfully'),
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
    frappe.set_route('Form', 'Meeting Room Reservation', docName);
}

function handle_cancel(docName) {
    let dialog = new frappe.ui.Dialog({
        title: __('Cancel Meeting Room Reservation'),
        fields: [
            {
                label: __('Cancellation Reason'),
                fieldname: 'cancel_reason',
                fieldtype: 'Small Text',
                reqd: 1,
                description: __('Please provide a reason for cancelling this meeting reservation')
            }
        ],
        primary_action_label: __('Cancel Reservation'),
        primary_action(values) {
            // First set the cancel reason, then cancel the document
            frappe.call({
                method: 'frappe.client.set_value',
                args: {
                    doctype: 'Meeting Room Reservation',
                    name: docName,
                    fieldname: {
                        'cancellation_reason': values.cancel_reason,
                        'status': "Cancelled"
                    }
                },
                callback: function(r) {
                    if (r.message) {
                        // Now cancel the document (sets docstatus to 2)
                        frappe.call({
                            method: 'frappe.client.cancel',
                            args: {
                                doctype: 'Meeting Room Reservation',
                                name: docName
                            },
                            callback: function(r) {
                                if (r.message) {
                                    frappe.show_alert({
                                        message: __('Meeting reservation cancelled successfully'),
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

function handle_change_room(docName) {
    // First get current room details
    frappe.call({
        method: 'frappe.client.get',
        args: {
            doctype: 'Meeting Room Reservation',
            name: docName
        },
        callback: function(r) {
            if (r.message) {
                let current_room = r.message.meeting_room;
                let current_room_type = r.message.room_type;
                
                let dialog = new frappe.ui.Dialog({
                    title: __('Change Meeting Room'),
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
                                    dialog.set_df_property('new_meeting_room', 'get_query', function() {
                                        return {
                                            filters: {
                                                'room_type': room_type,
                                                'is_meeting_room': 1
                                            }
                                        };
                                    });
                                    dialog.fields_dict.new_meeting_room.refresh();
                                }
                            }
                        },
                        {
                            label: __('New Meeting Room'),
                            fieldname: 'new_meeting_room',
                            fieldtype: 'Link',
                            options: 'Room',
                            reqd: 1,
                            get_query: function() {
                                return {
                                    filters: {
                                        'room_type': current_room_type,
                                        'is_meeting_room': 1
                                    }
                                };
                            }
                        },
                        {
                            label: __('Reason for Room Change'),
                            fieldname: 'change_reason',
                            fieldtype: 'Small Text',
                            reqd: 1,
                            description: __('Please provide a reason for changing the meeting room')
                        }
                    ],
                    primary_action_label: __('Change Room'),
                    primary_action(values) {
                        if (values.new_meeting_room === current_room) {
                            frappe.msgprint(__('Please select a different room'));
                            return;
                        }
                        
                        frappe.call({
                            method: 'frappe.client.set_value',
                            args: {
                                doctype: 'Meeting Room Reservation',
                                name: docName,
                                fieldname: {
                                    'meeting_room': values.new_meeting_room,
                                    'room_type': values.new_room_type,
                                    'internal_notes': `Room changed from ${current_room} to ${values.new_meeting_room}. Reason: ${values.change_reason}`
                                }
                            },
                            callback: function(r) {
                                if (r.message) {
                                    frappe.show_alert({
                                        message: __('Meeting room changed successfully from {0} to {1}', [current_room, values.new_meeting_room]),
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