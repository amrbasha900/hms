// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.ui.form.on("Meeting Room Reservation", {
    refresh: function(frm) {
        // Set meeting room filter to only show meeting rooms
        frm.set_query('meeting_room', function() {
            return {
                filters: {
                    'is_meeting_room': 1
                }
            };
        });
        
        // Add custom buttons
        if (frm.doc.name && !frm.doc.__islocal) {
            add_custom_buttons(frm);
        }
        
        // Color code status
        set_status_indicator(frm);
    },
    
    meeting_room: function(frm) {
        if (frm.doc.meeting_room) {
            // Fetch room details
            frappe.call({
                method: 'frappe.client.get',
                args: {
                    doctype: 'Room',
                    name: frm.doc.meeting_room
                },
                callback: function(r) {
                    if (r.message) {
                        frm.set_value('room_type', r.message.room_type);
                        
                        // Get rate from room if not already set
                        if (!frm.doc.hourly_rate && r.message.rate) {
                            frm.set_value('hourly_rate', r.message.rate);
                        }
                    }
                }
            });
        }
        
        // Check availability when room or datetime changes
        check_room_availability(frm);
    },
    
    start_datetime: function(frm) {
        calculate_duration(frm);
        check_room_availability(frm);
    },
    
    end_datetime: function(frm) {
        calculate_duration(frm);
        check_room_availability(frm);
    },
    
    hourly_rate: function(frm) {
        calculate_amounts(frm);
    },
    
    additional_charges: function(frm) {
        calculate_amounts(frm);
    },
    
    discount_percent: function(frm) {
        calculate_amounts(frm);
    },
    
    organizer_name: function(frm) {
        // Auto-fill meeting title if empty
        if (!frm.doc.meeting_title && frm.doc.organizer_name) {
            frm.set_value('meeting_title', `Meeting with ${frm.doc.organizer_name}`);
        }
    }
});

// Child table events
frappe.ui.form.on("Meeting Room Charge", {
    charges_table_add: function(frm) {
        calculate_financial_summary(frm);
    },
    
    charges_table_remove: function(frm) {
        calculate_financial_summary(frm);
    },
    
    quantity: function(frm, cdt, cdn) {
        calculate_charge_amount(frm, cdt, cdn);
    },
    
    rate: function(frm, cdt, cdn) {
        calculate_charge_amount(frm, cdt, cdn);
    }
});

frappe.ui.form.on("Meeting Room Payment", {
    payments_table_add: function(frm) {
        calculate_financial_summary(frm);
    },
    
    payments_table_remove: function(frm) {
        calculate_financial_summary(frm);
    },
    
    amount: function(frm) {
        calculate_financial_summary(frm);
    },
    
    payment_status: function(frm) {
        calculate_financial_summary(frm);
    }
});

frappe.ui.form.on("Meeting Room Break", {
    start_time: function(frm, cdt, cdn) {
        calculate_break_duration(frm, cdt, cdn);
    },
    
    end_time: function(frm, cdt, cdn) {
        calculate_break_duration(frm, cdt, cdn);
    }
});

function add_custom_buttons(frm) {
    // Status change buttons
    if (frm.doc.docstatus === 1) {
        if (frm.doc.status === 'Confirmed') {
            frm.add_custom_button(__('Mark In Progress'), function() {
                frappe.call({
                    method: 'mark_in_progress',
                    doc: frm.doc,
                    callback: function(r) {
                        frm.reload_doc();
                    }
                });
            }).addClass('btn-warning');
        }
        
        if (frm.doc.status === 'In Progress') {
            frm.add_custom_button(__('Mark Completed'), function() {
                frappe.call({
                    method: 'mark_completed',
                    doc: frm.doc,
                    callback: function(r) {
                        frm.reload_doc();
                    }
                });
            }).addClass('btn-success');
        }
        
        if (['Confirmed', 'In Progress'].includes(frm.doc.status)) {
            frm.add_custom_button(__('Mark No Show'), function() {
                frappe.confirm(__('Are you sure you want to mark this as No Show?'), function() {
                    frappe.call({
                        method: 'mark_no_show',
                        doc: frm.doc,
                        callback: function(r) {
                            frm.reload_doc();
                        }
                    });
                });
            }).addClass('btn-danger');
        }
    }
    
    // Quick action buttons
    frm.add_custom_button(__('Add Charge'), function() {
        add_charge_dialog(frm);
    }, __('Actions'));
    
    frm.add_custom_button(__('Add Payment'), function() {
        add_payment_dialog(frm);
    }, __('Actions'));
    
    frm.add_custom_button(__('Check Availability'), function() {
        check_room_availability(frm, true);
    }, __('Actions'));
}

function set_status_indicator(frm) {
    if (frm.doc.status) {
        const status_colors = {
            'Draft': 'gray',
            'Confirmed': 'blue',
            'In Progress': 'orange',
            'Completed': 'green',
            'Cancelled': 'red',
            'No Show': 'darkgray'
        };
        
        frm.page.set_indicator(frm.doc.status, status_colors[frm.doc.status] || 'gray');
    }
}

function calculate_duration(frm) {
    if (frm.doc.start_datetime && frm.doc.end_datetime) {
        const start = new Date(frm.doc.start_datetime);
        const end = new Date(frm.doc.end_datetime);
        
        if (end <= start) {
            frappe.msgprint(__('End datetime must be after start datetime'));
            frm.set_value('duration_hours', 0);
            return;
        }
        
        const duration_ms = end - start;
        const duration_hours = duration_ms / (1000 * 60 * 60);
        
        frm.set_value('duration_hours', Math.round(duration_hours * 100) / 100);
        
        // Auto-calculate amounts
        calculate_amounts(frm);
    }
}

function calculate_amounts(frm) {
    // Calculate base amount
    let base_amount = 0;
    if (frm.doc.hourly_rate && frm.doc.duration_hours) {
        base_amount = frm.doc.hourly_rate * frm.doc.duration_hours;
    }
    frm.set_value('base_amount', base_amount);
    
    // Calculate discount amount
    let discount_amount = 0;
    if (frm.doc.discount_percent && base_amount) {
        discount_amount = (base_amount * frm.doc.discount_percent) / 100;
    }
    frm.set_value('discount_amount', discount_amount);
    
    // Calculate total amount
    const total_amount = base_amount - discount_amount + (frm.doc.additional_charges || 0);
    frm.set_value('total_amount', Math.max(total_amount, 0));
}

function calculate_charge_amount(frm, cdt, cdn) {
    const row = locals[cdt][cdn];
    const amount = (row.quantity || 0) * (row.rate || 0);
    frappe.model.set_value(cdt, cdn, 'amount', amount);
    
    setTimeout(() => {
        calculate_financial_summary(frm);
    }, 100);
}

function calculate_break_duration(frm, cdt, cdn) {
    const row = locals[cdt][cdn];
    
    if (row.start_time && row.end_time) {
        const start_time = new Date(`1970-01-01T${row.start_time}`);
        const end_time = new Date(`1970-01-01T${row.end_time}`);
        
        let duration_ms = end_time - start_time;
        
        // Handle overnight breaks
        if (duration_ms <= 0) {
            duration_ms += 24 * 60 * 60 * 1000; // Add 24 hours
        }
        
        const duration_minutes = duration_ms / (1000 * 60);
        frappe.model.set_value(cdt, cdn, 'duration_minutes', Math.round(duration_minutes));
    }
}

function calculate_financial_summary(frm) {
    // Calculate total charges
    let total_charges = 0;
    if (frm.doc.charges_table) {
        frm.doc.charges_table.forEach(charge => {
            total_charges += (charge.amount || 0);
        });
    }
    frm.set_value('total_charges', total_charges);
    
    // Calculate total payments
    let total_payments = 0;
    if (frm.doc.payments_table) {
        frm.doc.payments_table.forEach(payment => {
            if (payment.payment_status === 'Received') {
                total_payments += (payment.amount || 0);
            }
        });
    }
    frm.set_value('total_payments', total_payments);
    
    // Calculate balance amount
    const balance = total_charges - total_payments;
    frm.set_value('balance_amount', balance);
    
    // Update payment status
    let payment_status = 'Pending';
    if (total_payments <= 0) {
        payment_status = 'Pending';
    } else if (total_payments >= total_charges) {
        payment_status = total_payments > total_charges ? 'Overpaid' : 'Paid';
    } else {
        payment_status = 'Partial';
    }
    frm.set_value('payment_status', payment_status);
}

function check_room_availability(frm, show_message = false) {
    if (frm.doc.meeting_room && frm.doc.start_datetime && frm.doc.end_datetime) {
        frappe.call({
            method: 'hms.hms.doctype.meeting_room_reservation.meeting_room_reservation.get_room_availability',
            args: {
                meeting_room: frm.doc.meeting_room,
                start_datetime: frm.doc.start_datetime,
                end_datetime: frm.doc.end_datetime,
                exclude_reservation: frm.doc.name
            },
            callback: function(r) {
                if (r.message) {
                    if (r.message.available) {
                        if (show_message) {
                            frappe.show_alert({
                                message: __('Room is available for the selected time'),
                                indicator: 'green'
                            });
                        }
                        frm.dashboard.clear_comment();
                    } else {
                        let conflict_msg = __('Room is not available! Conflicting reservations:');
                        r.message.conflicts.forEach(conflict => {
                            conflict_msg += `<br>• ${conflict.name} - ${conflict.meeting_title} (${conflict.organizer_name})`;
                        });
                        
                        frm.dashboard.add_comment(conflict_msg, 'red', true);
                        
                        if (show_message) {
                            frappe.msgprint({
                                title: __('Room Not Available'),
                                message: conflict_msg,
                                indicator: 'red'
                            });
                        }
                    }
                }
            }
        });
    }
}

function add_charge_dialog(frm) {
    const dialog = new frappe.ui.Dialog({
        title: __('Add Charge'),
        fields: [
            {
                fieldtype: 'Select',
                fieldname: 'charge_type',
                label: __('Charge Type'),
                options: 'Room Rental\nEquipment\nCatering\nTechnical Support\nCleaning\nSecurity\nOvertime\nCancellation Fee\nDamage Charge\nOther',
                reqd: 1
            },
            {
                fieldtype: 'Data',
                fieldname: 'description',
                label: __('Description'),
                reqd: 1
            },
            {
                fieldtype: 'Float',
                fieldname: 'quantity',
                label: __('Quantity'),
                default: 1,
                reqd: 1
            },
            {
                fieldtype: 'Currency',
                fieldname: 'rate',
                label: __('Rate'),
                reqd: 1
            },
            {
                fieldtype: 'Small Text',
                fieldname: 'remarks',
                label: __('Remarks')
            }
        ],
        primary_action_label: __('Add Charge'),
        primary_action: function(values) {
            frappe.call({
                method: 'hms.hms.doctype.meeting_room_reservation.meeting_room_reservation.add_charge',
                args: {
                    reservation_name: frm.doc.name,
                    charge_type: values.charge_type,
                    description: values.description,
                    quantity: values.quantity,
                    rate: values.rate,
                    remarks: values.remarks
                },
                callback: function(r) {
                    if (r.message && r.message.status === 'success') {
                        frappe.show_alert({
                            message: r.message.message,
                            indicator: 'green'
                        });
                        frm.reload_doc();
                        dialog.hide();
                    } else {
                        frappe.msgprint(r.message ? r.message.message : __('Error adding charge'));
                    }
                }
            });
        }
    });
    
    dialog.show();
}

function add_payment_dialog(frm) {
    const dialog = new frappe.ui.Dialog({
        title: __('Add Payment'),
        fields: [
            {
                fieldtype: 'Select',
                fieldname: 'payment_method',
                label: __('Payment Method'),
                options: 'Cash\nCredit Card\nDebit Card\nBank Transfer\nCheck\nOnline Payment\nOther',
                reqd: 1
            },
            {
                fieldtype: 'Currency',
                fieldname: 'amount',
                label: __('Amount'),
                reqd: 1
            },
            {
                fieldtype: 'Data',
                fieldname: 'reference_no',
                label: __('Reference No'),
                description: __('Transaction ID, Check No, etc.')
            },
            {
                fieldtype: 'Small Text',
                fieldname: 'remarks',
                label: __('Remarks')
            }
        ],
        primary_action_label: __('Add Payment'),
        primary_action: function(values) {
            frappe.call({
                method: 'hms.hms.doctype.meeting_room_reservation.meeting_room_reservation.add_payment',
                args: {
                    reservation_name: frm.doc.name,
                    payment_method: values.payment_method,
                    amount: values.amount,
                    reference_no: values.reference_no,
                    remarks: values.remarks
                },
                callback: function(r) {
                    if (r.message && r.message.status === 'success') {
                        frappe.show_alert({
                            message: r.message.message,
                            indicator: 'green'
                        });
                        frm.reload_doc();
                        dialog.hide();
                    } else {
                        frappe.msgprint(r.message ? r.message.message : __('Error adding payment'));
                    }
                }
            });
        }
    });
    
    dialog.show();
}