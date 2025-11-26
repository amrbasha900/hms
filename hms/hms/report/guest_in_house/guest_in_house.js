// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.query_reports["Guest In House"] = {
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
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_days(frappe.datetime.get_today(), -7)
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_days(frappe.datetime.get_today(), 1)
        }
    ],
    
    onload: function(report) {
        report.page.add_inner_button(__("Refresh"), function() {
            report.refresh();
        });
    },
    
    "formatter": function(value, row, column, data, default_formatter) {
        value = default_formatter(value, row, column, data);
        
        if (column.fieldname == "guest_bill_button") {
            if (data && data.status === "Check-In") {
                value = `<button class="btn btn-xs btn-primary guest-bill-btn" data-name="${data.name}">Guest Bill</button>`;
            } else {
                value = `<span class="text-muted">-</span>`;
            }
        }
        
        if (column.fieldname == "check_out_button") {
            // Check if departure date is today and status is Check-In
            let today = frappe.datetime.get_today();
            let departureDate = data.departure_date ? frappe.datetime.str_to_obj(data.departure_date).toDateString() : null;
            let todayObj = frappe.datetime.str_to_obj(today).toDateString();
            
            if (data && data.status === "Check-In" && departureDate === todayObj) {
                // Debug logging
                console.log('Checking balance for:', data.name);
                console.log('Balance value:', data.balance);
                console.log('Balance type:', typeof data.balance);
                
                // Convert balance to number and check if it's 0
                let numericBalance = 0;
                if (data.balance !== null && data.balance !== undefined && data.balance !== '') {
                    numericBalance = parseFloat(data.balance);
                }
                
                console.log('Numeric balance:', numericBalance);
                console.log('Is balance greater than 0?', numericBalance > 0);
                
                // If balance is greater than 0, disable checkout
                if (numericBalance > 0) {
                    value = `<span class="text-warning" title="Cannot check-out: Outstanding balance ${numericBalance}" style="font-weight: bold;">Check-Out Disabled (Balance: ${format_currency(numericBalance)})</span>`;
                } else {
                    value = `<button class="btn btn-xs btn-danger check-out-btn" data-name="${data.name}" data-balance="${numericBalance}">Check-Out</button>`;
                }
            } else if (data && data.status === "Check-Out") {
                value = `<span class="text-muted">Already Checked-Out</span>`;
            } else if (departureDate !== todayObj) {
                value = `<span class="text-muted">Not Today's Departure</span>`;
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
        
        // Add highlight for group reservations
        if (column.fieldname == "source_reference" && data.source_reference) {
            value = `<span class="text-primary"><strong>${data.source_reference}</strong></span>`;
        }
        
        return value;
    },
    
    after_datatable_render: function(datatable_obj) {
        $(datatable_obj.wrapper).find(".guest-bill-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            handle_guest_bill(docName);
        });
        
        $(datatable_obj.wrapper).find(".check-out-btn").on("click", function() {
            const docName = $(this).attr("data-name");
            const buttonBalance = $(this).attr("data-balance");
            console.log('Button clicked for:', docName, 'with balance:', buttonBalance);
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
    }
};

function handle_guest_bill(docName) {
    console.log('handle_guest_bill called for:', docName);
    
    // First check if Guest Bill already exists for this reservation
    frappe.call({
        method: 'frappe.client.get_list',
        args: {
            doctype: 'Guest Bill',
            filters: {
                'confirmation_no': docName
            },
            fields: ['name', 'guest_name', 'room', 'total_amount']
        },
        callback: function(r) {
            if (r.message && r.message.length > 0) {
                // Guest Bill already exists, open it
                let existingBill = r.message[0];
                frappe.msgprint({
                    title: __('Guest Bill Exists'),
                    message: __('Guest Bill <strong>{0}</strong> already exists for this reservation.<br>Opening existing bill...', 
                              [existingBill.name]),
                    indicator: 'blue'
                });
                
                setTimeout(() => {
                    frappe.set_route('Form', 'Guest Bill', existingBill.name);
                }, 1000);
                
            } else {
                // No existing Guest Bill, create new one
                create_guest_bill(docName);
            }
        },
        error: function(r) {
            console.log('Error checking existing Guest Bill:', r);
            // If error in checking, proceed to create new bill
            create_guest_bill(docName);
        }
    });
}

function create_guest_bill(docName) {
    // Get Room Reservation details to populate Guest Bill
    frappe.call({
        method: 'frappe.client.get',
        args: {
            doctype: 'Room Reservation',
            name: docName
        },
        callback: function(r) {
            if (r.message) {
                let reservation = r.message;
                
                // Create new Guest Bill document
                frappe.call({
                    method: 'frappe.client.insert',
                    args: {
                        doc: {
                            doctype: 'Guest Bill',
                            room_reservation: reservation.name,
                            guest_name: reservation.guest_name,
                            room: reservation.room,
                            room_type: reservation.room_type,
                            arrival_date: reservation.arrival_date,
                            departure_date: reservation.departure_date,
                            number_of_nights: reservation.number_of_nights,
                            phone: reservation.phone,
                            email: reservation.email,
                            total_amount: reservation.total_amount,
                            booking_source: reservation.booking_source,
                            source_reference: reservation.source_reference
                        }
                    },
                    callback: function(r) {
                        if (r.message) {
                            frappe.show_alert({
                                message: __('Guest Bill {0} created successfully for {1}', 
                                          [r.message.name, reservation.guest_name]),
                                indicator: 'green'
                            });
                            
                            // Open the newly created Guest Bill
                            setTimeout(() => {
                                frappe.set_route('Form', 'Guest Bill', r.message.name);
                            }, 1000);
                            
                        } else {
                            frappe.msgprint({
                                title: __('Error'),
                                message: __('Failed to create Guest Bill. Please try again.'),
                                indicator: 'red'
                            });
                        }
                    },
                    error: function(r) {
                        console.log('Error creating Guest Bill:', r);
                        frappe.msgprint({
                            title: __('Error'),
                            message: __('An error occurred while creating Guest Bill: {0}', 
                                      [r.message || 'Unknown error']),
                            indicator: 'red'
                        });
                    }
                });
            } else {
                frappe.msgprint({
                    title: __('Error'),
                    message: __('Could not retrieve reservation details. Please refresh and try again.'),
                    indicator: 'red'
                });
            }
        },
        error: function(r) {
            console.log('Error getting reservation:', r);
            frappe.msgprint({
                title: __('Error'),
                message: __('Failed to get reservation details: {0}', [r.message || 'Unknown error']),
                indicator: 'red'
            });
        }
    });
}

function handle_check_out(docName) {
    console.log('handle_check_out called for:', docName);
    
    // Get fresh data from server to double-check balance
    frappe.call({
        method: 'frappe.client.get',
        args: {
            doctype: 'Room Reservation',
            name: docName
        },
        callback: function(r) {
            console.log('Server response:', r);
            
            if (r.message) {
                let reservation = r.message;
                let balance = reservation.balance;
                let guest_name = reservation.guest_name;
                
                console.log('Fresh balance from server:', balance);
                console.log('Balance type:', typeof balance);
                console.log('Guest name:', guest_name);
                
                // Convert to number for comparison
                let numericBalance = 0;
                if (balance !== null && balance !== undefined && balance !== '') {
                    numericBalance = parseFloat(balance);
                    if (isNaN(numericBalance)) {
                        numericBalance = 0;
                    }
                }
                
                console.log('Is balance greater than 0?', numericBalance > 0);
                
                // Prevent checkout if balance is greater than 0
                if (numericBalance > 0) {
                    frappe.msgprint({
                        title: __('Check-Out Not Allowed'),
                        message: __('Cannot check-out guest {0}.<br><br>Reason: Outstanding balance of {1}.<br><br>Please ensure the guest has paid their full bill (balance = 0) before proceeding with check-out.', 
                                  [guest_name, format_currency(numericBalance, frappe.boot.sysdefaults.currency)]),
                        indicator: 'red'
                    });
                    return false;
                }
                
                // Proceed with checkout if balance is 0 (fully paid)
                frappe.confirm(
                    __('Are you sure you want to check-out guest <strong>{0}</strong>?<br><br>Current balance: <strong>{1}</strong> (Fully Paid)', 
                      [guest_name, format_currency(numericBalance, frappe.boot.sysdefaults.currency)]),
                    function() {
                        // Perform the checkout
                        frappe.call({
                            method: 'frappe.client.set_value',
                            args: {
                                doctype: 'Room Reservation',
                                name: docName,
                                fieldname: {
                                    'status': 'Check-Out'
                                }
                            },
                            callback: function(r) {
                                if (r.message) {
                                    frappe.show_alert({
                                        message: __('Guest {0} checked out successfully', [guest_name]),
                                        indicator: 'green'
                                    });
                                    frappe.query_report.refresh();
                                } else {
                                    frappe.msgprint({
                                        title: __('Error'),
                                        message: __('Failed to check-out guest. Please try again.'),
                                        indicator: 'red'
                                    });
                                }
                            },
                            error: function(r) {
                                console.log('Checkout error:', r);
                                frappe.msgprint({
                                    title: __('Error'),
                                    message: __('An error occurred while checking out the guest: {0}', [r.message || 'Unknown error']),
                                    indicator: 'red'
                                });
                            }
                        });
                    },
                    function() {
                        // User cancelled - do nothing
                        console.log('User cancelled checkout');
                    }
                );
            } else {
                frappe.msgprint({
                    title: __('Error'),
                    message: __('Could not retrieve reservation details. Please refresh and try again.'),
                    indicator: 'red'
                });
            }
        },
        error: function(r) {
            console.log('Error getting reservation:', r);
            frappe.msgprint({
                title: __('Error'),
                message: __('Failed to get reservation details: {0}', [r.message || 'Unknown error']),
                indicator: 'red'
            });
        }
    });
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