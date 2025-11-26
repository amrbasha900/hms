frappe.ui.form.on('Room Reservation', {
    refresh: function(frm) {
        // Calculate and display billing information
        //frm.trigger('calculate_billing_summary');
        if (frm.doc.docstatus === 1) {
            setTimeout(() => {
                //frm.trigger('calculate_billing_summary');
            }, 500);
        }
        // Add action buttons if reservation is submitted
        if (frm.doc.docstatus === 1) {
            // Add Charge button
            frm.add_custom_button(__('Add Charge'), function() {
                add_charge_to_bill(frm);
            }, __('Actions'));
            
            // Add Payment button
            frm.add_custom_button(__('Add Payment'), function() {
                add_payment_to_bill(frm);
            }, __('Actions'));
            
            // Add Print Bill button
            frm.add_custom_button(__('Print Bill'), function() {
                print_guest_bill(frm);
            }, __('Actions'));
            
            // Add View Bill button
            frm.add_custom_button(__('View Bill'), function() {
                view_guest_bill(frm);
            }, __('Actions'));
        }
        if (frm.doc.docstatus === 1 && frm.doc.source_reference) {
            frm.add_custom_button(__('Sync to Group Reservation'), function() {
                sync_to_group_reservation(frm);
            }, __('Actions'));
        }
        if (frm.doc.docstatus === 1) {
            frm.add_custom_button(__('Refresh Billing'), function() {
                frm.trigger('calculate_billing_summary');
                frappe.show_alert({
                    message: __('Billing information refreshed'),
                    indicator: 'green'
                });
            }, __('Actions'));
        }
        // Preserve existing refresh functionality
        //frm.trigger('calculate_total');
        //frm.trigger('calculate_billing_summary');
    },
    
    onload: function(frm) {
        // Calculate billing on form load
        //frm.trigger('calculate_billing_summary');
    },
    onload_post_render: function(frm) {
        if (frm.doc.docstatus === 1) {
            // Add visibility change listener to refresh billing when user returns to tab
            document.addEventListener('visibilitychange', function() {
                if (!document.hidden && frm.doc.name) {
                    setTimeout(() => {
                        //frm.trigger('calculate_billing_summary');
                    }, 500);
                }
            });
        }
    },
    
    calculate_billing_summary: function(frm) {
        if (frm.doc.name && frm.doc.docstatus === 1) {
            calculate_guest_bill_summary(frm);
        }
    },
    
    // Preserve existing Room Reservation calculation functions
    // arrival_date: function(frm) {
    //     frm.trigger('calculate_nights');
    //     frm.trigger('calculate_total_amount');
    // },
    
    // departure_date: function(frm) {
    //     frm.trigger('calculate_nights');
    //     frm.trigger('calculate_total_amount');
    // },
    
    room_rate: function(frm) {
        frm.trigger('calculate_total_amount');
    },
    
    fixed_charge: function(frm) {
        frm.trigger('calculate_total_amount');
    },
    
    fixed_charge_amount: function(frm) {
        frm.trigger('calculate_total_amount');
    },
    
    calculate_nights: function(frm) {
        if (frm.doc.arrival_date && frm.doc.departure_date) {
            let arrival = moment(frm.doc.arrival_date);
            let departure = moment(frm.doc.departure_date);
            
            if (departure.isAfter(arrival)) {
                let nights = departure.diff(arrival, 'days');
                
                // Only add extra night if departure time is actually later than arrival time
                // and they are on different calendar days
                let total_hours = departure.diff(arrival, 'hours');
                let remaining_hours = total_hours % 24;
                
                // If there are remaining hours AND the dates are different calendar days
                if (remaining_hours > 0 && nights > 0) {
                    nights += 1;
                }
                // If same calendar day but different times, it's still 0 nights
                else if (nights === 0 && total_hours > 0) {
                    nights = 1; // Same day checkout = 0 nights
                }
                
                frm.set_value('number_of_nights', nights);
            } else if (departure.isSame(arrival, 'day')) {
                // Same day arrival and departure = 0 nights
                frm.set_value('number_of_nights', 1);
            } else {
                // Departure before arrival = invalid
                frm.set_value('number_of_nights', 0);
                frappe.msgprint(__('Departure date must be after arrival date'));
            }
        }
    },
    
    calculate_total_amount: function(frm) {
        if (frm.doc.room_rate && frm.doc.number_of_nights) {
            let total = frm.doc.room_rate * frm.doc.number_of_nights;
            
            if (frm.doc.fixed_charge && frm.doc.fixed_charge_amount) {
                total += frm.doc.fixed_charge_amount;
            }
            
            frm.set_value('total_amount', total);
        }
    },
    arrival_date: function(frm) {
        if (frm.doc.docstatus === 1) {
            show_sync_alert(frm, 'Arrival date updated');
        }
        frm.trigger('calculate_nights');
        frm.trigger('calculate_total_amount');
    },
    
    departure_date: function(frm) {
        if (frm.doc.docstatus === 1) {
            show_sync_alert(frm, 'Departure date updated');
        }
        frm.trigger('calculate_nights');
        frm.trigger('calculate_total_amount');
    },
    
    room_rate: function(frm) {
        if (frm.doc.docstatus === 1) {
            show_sync_alert(frm, 'Room rate updated');
        }
        frm.trigger('calculate_total_amount');
    }
});

function calculate_guest_bill_summary(frm) {
    // First force update the reservation from bills
    frappe.call({
        method: 'hms.hms.doctype.guest_bill.guest_bill.force_update_reservation_from_bills',
        args: {
            confirmation_no: frm.doc.name
        },
        callback: function(r) {
            if (r.message && r.message.success) {
                // Update the form fields directly
                frm.set_value('debit', r.message.debit);
                frm.set_value('credit', r.message.credit);
                frm.set_value('balance', r.message.balance);
                frm.set_value('total_amount', r.message.balance);
                
                // Refresh the fields to show updated values
                frm.refresh_field('debit');
                frm.refresh_field('credit');
                frm.refresh_field('balance');
                frm.refresh_field('total_amount');
                
                // Auto-sync to group reservation if applicable
                if (frm.doc.source_reference && frm.doc.docstatus === 1) {
                    auto_sync_amount_to_group(frm);
                }
            }
        }
    });
}



function add_charge_to_bill(frm) {
    // First, get the Guest Bill for this reservation
    frappe.call({
        method: 'frappe.client.get_value',
        args: {
            doctype: 'Guest Bill',
            filters: {
                'confirmation_no': frm.doc.name
            },
            fieldname: 'name'
        },
        callback: function(r) {
            if (r.message && r.message.name) {
                // Show dialog to add charge
                let charge_dialog = new frappe.ui.Dialog({
                    title: __('Add Charge to Bill'),
                    fields: [
                        {
                            fieldtype: 'Link',
                            fieldname: 'item',
                            options: "Item",
                            label: __('Item/Service'),
                            reqd: 1,
                            get_query: function() {
                                return {
                                    filters: {
                                        'is_sales_item': 1
                                    }
                                }
                            }
                        },
                        {
                            fieldtype: 'Float',
                            fieldname: 'qty',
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
                            fieldtype: 'Currency',
                            fieldname: 'amount',
                            label: __('Amount'),
                            read_only: 1
                        }
                    ],
                    primary_action_label: __('Add Charge'),
                    primary_action: function(values) {
                        add_item_to_guest_bill(r.message.name, values, frm);
                        charge_dialog.hide();
                    }
                });
                
                // Auto-populate rate when item is selected
                charge_dialog.fields_dict.item.df.onchange = function() {
                    let item = charge_dialog.get_value('item');
                    if (item) {
                        frappe.call({
                            method: 'frappe.client.get_value',
                            args: {
                                doctype: 'Item',
                                filters: {'name': item},
                                fieldname: 'standard_rate'
                            },
                            callback: function(r) {
                                if (r.message && r.message.standard_rate) {
                                    charge_dialog.set_value('rate', r.message.standard_rate);
                                    calculate_dialog_amount(charge_dialog);
                                }
                            }
                        });
                    }
                };
                
                // Calculate amount when qty or rate changes
                charge_dialog.fields_dict.qty.$input.on('change keyup', function() {
                    calculate_dialog_amount(charge_dialog);
                });
                charge_dialog.fields_dict.rate.$input.on('change keyup', function() {
                    calculate_dialog_amount(charge_dialog);
                });
                
                charge_dialog.show();
            } else {
                frappe.msgprint(__('No Guest Bill found for this reservation'));
            }
        }
    });
}

function add_payment_to_bill(frm) {
    // Get the Guest Bill for this reservation
    frappe.call({
        method: 'frappe.client.get_value',
        args: {
            doctype: 'Guest Bill',
            filters: {
                'confirmation_no': frm.doc.name
            },
            fieldname: ['name', 'total_amount']
        },
        callback: function(r) {
            if (r.message && r.message.name) {
                let bill = r.message;
                
                // Show dialog to add payment
                let payment_dialog = new frappe.ui.Dialog({
                    title: __('Add Payment'),
                    fields: [
                        {
                            fieldtype: 'Currency',
                            fieldname: 'payment_amount',
                            label: __('Payment Amount'),
                            reqd: 1,
                            default: bill.total_amount
                        },
                        {
                            fieldtype: 'Select',
                            fieldname: 'payment_method',
                            label: __('Payment Method'),
                            options: 'Cash\nCredit Card\nDebit Card\nBank Transfer\nCheque',
                            default: 'Cash',
                            reqd: 1
                        },
                        {
                            fieldtype: 'Data',
                            fieldname: 'reference_no',
                            label: __('Reference Number')
                        },
                        {
                            fieldtype: 'Small Text',
                            fieldname: 'remarks',
                            label: __('Remarks')
                        }
                    ],
                    primary_action_label: __('Add Payment'),
                    primary_action: function(values) {
                        process_bill_payment(bill.name, values, frm);
                        payment_dialog.hide();
                    }
                });
                
                payment_dialog.show();
            } else {
                frappe.msgprint(__('No Guest Bill found for this reservation'));
            }
        }
    });
}

function calculate_dialog_amount(dialog) {
    let qty = dialog.get_value('qty') || 0;
    let rate = dialog.get_value('rate') || 0;
    let amount = qty * rate;
    dialog.set_value('amount', amount);
}

function add_item_to_guest_bill(bill_name, item_data, frm) {
    // Always use server method to maintain single bill approach
    add_item_to_guest_bill_server(bill_name, item_data, frm);
}

function update_bill_with_item(bill_doc, item_data, frm) {
    // Add new item to the bill
    if (!bill_doc.items) {
        bill_doc.items = [];
    }
    
    bill_doc.items.push({
        item: item_data.item,
        qty: item_data.qty,
        rate: item_data.rate,
        amount: item_data.amount
    });
    
    // Recalculate total
    let total = 0;
    bill_doc.items.forEach(function(item) {
        total += item.amount || 0;
    });
    bill_doc.total_amount = total;
    
    // Save the updated bill (without changing docstatus)
    frappe.call({
        method: 'frappe.client.save',
        args: {
            doc: bill_doc
        },
        callback: function(r) {
            if (r.message) {
                frappe.msgprint(__('Charge added successfully to bill {0}', [r.message.name]));
                frm.reload_doc();
            }
        }
    });
}


// Server-side method to add item to bill (maintains single bill)
function add_item_to_guest_bill_server(bill_name, item_data, frm) {
    frappe.call({
        method: 'hms.hms.doctype.room_reservation.room_reservation.add_item_to_bill',
        args: {
            bill_name: bill_name,
            item: item_data.item,
            qty: item_data.qty,
            rate: item_data.rate,
            amount: item_data.amount
        },
        callback: function(result) {
            if (result.message && result.message.success) {
                frappe.show_alert({
                    message: result.message.message,
                    indicator: 'green'
                });
                
                // Immediately update the reservation fields without full reload
                if (result.message.reservation_update) {
                    let update = result.message.reservation_update;
                    frm.set_value('debit', update.debit);
                    frm.set_value('credit', update.credit);
                    frm.set_value('balance', update.balance);
                    frm.set_value('total_amount', update.balance);
                    
                    // Refresh fields
                    frm.refresh_field('debit');
                    frm.refresh_field('credit');
                    frm.refresh_field('balance');
                    frm.refresh_field('total_amount');
                    
                    // Auto-sync to group if needed
                    if (frm.doc.source_reference) {
                        auto_sync_amount_to_group(frm);
                    }
                } else {
                    // Fallback to recalculate summary
                    setTimeout(() => {
                        frm.trigger('calculate_billing_summary');
                    }, 500);
                }
                
            } else {
                frappe.msgprint({
                    title: __('Error'),
                    message: result.message ? result.message.message : __('Failed to add item to bill'),
                    indicator: 'red'
                });
            }
        },
        error: function(r) {
            frappe.msgprint({
                title: __('Error'),
                message: __('Failed to add charge to bill'),
                indicator: 'red'
            });
        }
    });
}

function process_bill_payment(bill_name, payment_data, frm) {
    // Call Guest Bill's add_payment method directly
    frappe.call({
        method: 'frappe.client.get_doc',
        args: {
            doctype: 'Guest Bill',
            name: bill_name
        },
        callback: function(r) {
            if (r.message) {
                let bill_doc = r.message;
                
                // Call the add_payment method
                frappe.call({
                    method: 'hms.hms.doctype.guest_bill.guest_bill.add_payment',
                    args: {
                        doc: bill_doc,
                        amount: payment_data.payment_amount,
                        mode_of_payment: payment_data.payment_method,
                        reference_no: payment_data.reference_no,
                        remarks: payment_data.remarks
                    },
                    callback: function(result) {
                        if (result.message && result.message.success) {
                            frappe.show_alert({
                                message: result.message.message,
                                indicator: 'green'
                            });
                            
                            // Immediately update the reservation fields
                            if (result.message.reservation_update) {
                                let update = result.message.reservation_update;
                                frm.set_value('debit', update.debit);
                                frm.set_value('credit', update.credit);
                                frm.set_value('balance', update.balance);
                                frm.set_value('total_amount', update.balance);
                                
                                // Refresh fields
                                frm.refresh_field('debit');
                                frm.refresh_field('credit');
                                frm.refresh_field('balance');
                                frm.refresh_field('total_amount');
                                
                                // Auto-sync to group if needed
                                if (frm.doc.source_reference) {
                                    auto_sync_amount_to_group(frm);
                                }
                            } else {
                                // Fallback to recalculate summary
                                setTimeout(() => {
                                    frm.trigger('calculate_billing_summary');
                                }, 500);
                            }
                            
                        } else {
                            frappe.msgprint({
                                title: __('Error'),
                                message: result.message ? result.message.message : __('Failed to add payment'),
                                indicator: 'red'
                            });
                        }
                    }
                });
            }
        }
    });
}


function view_guest_bill(frm) {
    frappe.call({
        method: 'frappe.client.get_value',
        args: {
            doctype: 'Guest Bill',
            filters: {
                'confirmation_no': frm.doc.name
            },
            fieldname: 'name'
        },
        callback: function(r) {
            if (r.message && r.message.name) {
                frappe.set_route('Form', 'Guest Bill', r.message.name);
            } else {
                frappe.msgprint(__('No Guest Bill found for this reservation'));
            }
        }
    });
}

function print_guest_bill(frm) {
    frappe.call({
        method: 'frappe.client.get_value',
        args: {
            doctype: 'Guest Bill',
            filters: {
                'confirmation_no': frm.doc.name
            },
            fieldname: 'name'
        },
        callback: function(r) {
            if (r.message && r.message.name) {
                // Open print view for the guest bill
                window.open(`/printview?doctype=Guest%20Bill&name=${r.message.name}&format=Standard&no_letterhead=0&letterhead=No%20Letterhead&settings=%7B%7D`);
            } else {
                frappe.msgprint(__('No Guest Bill found for this reservation'));
            }
        }
    });
}

// Additional utility functions for Room Reservation
function validate_room_availability_client(frm) {
    if (frm.doc.room && frm.doc.arrival_date && frm.doc.departure_date) {
        frappe.call({
            method: 'frappe.client.get_list',
            args: {
                doctype: 'Room Reservation',
                filters: {
                    'room': frm.doc.room,
                    'arrival_date': ['<', frm.doc.departure_date],
                    'departure_date': ['>', frm.doc.arrival_date],
                    'docstatus': 1,
                    'status': ['!=', 'Cancelled'],
                    'name': ['!=', frm.doc.name || '']
                },
                fields: ['name', 'guest_name', 'arrival_date', 'departure_date']
            },
            callback: function(r) {
                if (r.message && r.message.length > 0) {
                    let conflicts = r.message.map(conflict => 
                        `${conflict.name} (${conflict.guest_name}): ${frappe.format(conflict.arrival_date, {fieldtype: 'Datetime'})} to ${frappe.format(conflict.departure_date, {fieldtype: 'Datetime'})}`
                    ).join('<br>');
                    
                    frappe.msgprint({
                        title: __('Room Availability Conflict'),
                        message: __('Room {0} has conflicting reservations:<br><br>{1}', [frm.doc.room, conflicts]),
                        indicator: 'orange'
                    });
                }
            }
        });
    }
}

// Function to refresh reservation calculations
function refresh_reservation_calculations(frm) {
    frm.trigger('calculate_nights');
    frm.trigger('calculate_total_amount');
    frm.trigger('calculate_billing_summary');
}
function show_sync_alert(frm, message) {
    if (frm.doc.source_reference) {
        frappe.show_alert({
            message: message + '. Click "Sync to Group Reservation" to update the group.',
            indicator: 'blue'
        });
    }
}

function sync_to_group_reservation(frm) {
    frappe.call({
        method: 'hms.hms.doctype.guest_bill.guest_bill.sync_reservation_to_group_reservation',
        args: {
            confirmation_no: frm.doc.name
        },
        freeze: true,
        freeze_message: __('Syncing to Group Reservation...'),
        callback: function(r) {
            if (r.message && r.message.success) {
                frappe.show_alert({
                    message: r.message.message,
                    indicator: 'green'
                });
                
                // Refresh the group reservation if it's open
                if (r.message.group_reservation) {
                    frappe.model.clear_doc("Group Reservation", r.message.group_reservation);
                }
            } else {
                frappe.msgprint({
                    title: __('Sync Error'),
                    message: r.message ? r.message.error : __('Failed to sync to Group Reservation'),
                    indicator: 'red'
                });
            }
        }
    });
}
function auto_sync_amount_to_group(frm) {
    if (frm.amount_sync_timeout) {
        clearTimeout(frm.amount_sync_timeout);
    }
    
    frm.amount_sync_timeout = setTimeout(() => {
        frappe.call({
            method: 'hms.hms.doctype.guest_bill.guest_bill.sync_reservation_to_group_reservation',
            args: {
                confirmation_no: frm.doc.name
            },
            freeze: false,
            callback: function(r) {
                if (r.message && r.message.success) {
                    frappe.show_alert({
                        message: __('Amount synced to Group Reservation'),
                        indicator: 'green'
                    });
                }
            }
        });
    }, 1000); // Reduced delay
}