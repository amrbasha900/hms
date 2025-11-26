// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.ui.form.on('Guest Bill', {
    refresh: function(frm) {
        // Add custom buttons based on status and docstatus
        if (frm.doc.docstatus === 1) {
            // Add payment button
            if (frm.doc.outstanding_amount > 0) {
                frm.add_custom_button(__('Record Payment'), function() {
                    show_payment_dialog(frm);
                }, __('Actions'));
            }
            
            // Add charges button
            frm.add_custom_button(__('Add Charges'), function() {
                show_add_charges_dialog(frm);
            }, __('Actions'));
            
            // Add move items button
            if (frm.doc.status === 'Due' || frm.doc.status === 'Partially Paid') {
                frm.add_custom_button(__('Move Items'), function() {
                    show_move_items_dialog(frm);
                }, __('Actions'));
            }
            
            // Add payment history button
            frm.add_custom_button(__('Payment History'), function() {
                show_payment_history(frm);
            }, __('Reports'));
            
            // Add print bill button
            frm.add_custom_button(__('Print Bill'), function() {
                frappe.utils.print(
                    frm.doc.doctype,
                    frm.doc.name,
                    frm.doc.letter_head,
                    frm.doc.language || frappe.boot.lang
                );
            });
        }
        
        // Show financial summary
        if (frm.doc.confirmation_no) {
            show_financial_summary(frm);
        }
        
        // Set indicator based on status
        set_status_indicator(frm);
        
        // Calculate total amount
        frm.trigger('calculate_total');
        
        // Add remove buttons to items table
        add_remove_buttons_to_items(frm);
    },
    
    confirmation_no: function(frm) {
        if (frm.doc.confirmation_no) {
            // Fetch reservation details and auto-populate
            frappe.call({
                method: 'frappe.client.get',
                args: {
                    doctype: 'Room Reservation',
                    name: frm.doc.confirmation_no
                },
                callback: function(r) {
                    if (r.message) {
                        let reservation = r.message;
                        
                        // Auto-populate fields
                        frm.set_value('guest_name', reservation.guest_name);
                        frm.set_value('customer', reservation.customer);
                        frm.set_value('currency', reservation.currency);
                        frm.set_value('room', reservation.room);
                        frm.set_value('room_type', reservation.room_type);
                        frm.set_value('arrival_date', reservation.arrival_date);
                        frm.set_value('departure_date', reservation.departure_date);
                        
                        frm.refresh();
                    }
                }
            });
        }
    },
    
    // Custom trigger for total calculation
    calculate_total: function(frm) {
        calculate_total_amount(frm);
    },
    
    before_save: function(frm) {
        // Calculate totals before saving
        frm.trigger('calculate_total');
    },
    
    onload: function(frm) {
        // Add custom CSS for better UI
        if (!$('#guest-bill-custom-css').length) {
            $('<style id="guest-bill-custom-css">')
                .text(`
                    .payment-summary {
                        background-color: #e7f3ff;
                        padding: 10px;
                        border-radius: 5px;
                        margin: 10px 0;
                    }
                    .financial-summary {
                        background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                        color: white;
                        padding: 15px;
                        border-radius: 8px;
                        margin: 10px 0;
                    }
                    .status-indicator {
                        padding: 4px 8px;
                        border-radius: 4px;
                        font-size: 12px;
                        font-weight: bold;
                    }
                    .deleted-item {
                        background-color: #f8d7da !important;
                        opacity: 0.7;
                    }
                    .moved-item {
                        background-color: #fff3cd !important;
                        opacity: 0.8;
                    }
                    .btn-remove-item {
                        background-color: #dc3545;
                        color: white;
                        border: none;
                        padding: 2px 6px;
                        border-radius: 3px;
                        font-size: 10px;
                        cursor: pointer;
                        margin-left: 5px;
                    }
                    .btn-remove-item:hover {
                        background-color: #c82333;
                    }
                `)
                .appendTo('head');
        }
    }
});

// Handle child table events for total calculation
frappe.ui.form.on('Guest Bill Items', {
    items_add: function(frm, cdt, cdn) {
        let row = locals[cdt][cdn];
        
        // Set default values for new row
        if (!row.posting_date) {
            frappe.model.set_value(cdt, cdn, 'posting_date', frappe.datetime.get_today());
        }
        
        if (!row.status) {
            frappe.model.set_value(cdt, cdn, 'status', 'Active');
        }
        
        if (!row.qty) {
            frappe.model.set_value(cdt, cdn, 'qty', 1);
        }
        
        frm.trigger('calculate_total');
    },
    
    items_remove: function(frm) {
        frm.trigger('calculate_total');
    },
    
    amount: function(frm) {
        frm.trigger('calculate_total');
    },
    
    // Calculate amount when rate or qty changes
    rate: function(frm, cdt, cdn) {
        calculate_item_amount(frm, cdt, cdn);
    },
    
    qty: function(frm, cdt, cdn) {
        calculate_item_amount(frm, cdt, cdn);
    }
});

// Handle child table events for payments
frappe.ui.form.on('Guest Bill Payments', {
    table_cpim_add: function(frm) {
        frm.trigger('calculate_total');
    },
    
    table_cpim_remove: function(frm) {
        frm.trigger('calculate_total');
    },
    
    amount: function(frm) {
        frm.trigger('calculate_total');
    }
});

// ============================================================================
// CALCULATION FUNCTIONS
// ============================================================================

function calculate_item_amount(frm, cdt, cdn) {
    let row = locals[cdt][cdn];
    
    if (row.rate && row.qty) {
        let amount = flt(row.rate * row.qty, precision('amount', row));
        frappe.model.set_value(cdt, cdn, 'amount', amount);
        frm.trigger('calculate_total');
    }
}

function calculate_total_amount(frm) {
    let total = 0;
    let total_payments = 0;
    
    // Calculate total from active items only
    if (frm.doc.items) {
        frm.doc.items.forEach(function(item) {
            if (item.status === 'Active' && item.amount) {
                total += flt(item.amount);
            }
        });
    }
    
    // Calculate total payments
    if (frm.doc.table_cpim) {
        frm.doc.table_cpim.forEach(function(payment) {
            if (payment.amount) {
                total_payments += flt(payment.amount);
            }
        });
    }
    
    frm.set_value('total_amount', flt(total, precision('total_amount')));
    frm.set_value('total_payments', flt(total_payments, precision('total_payments')));
    frm.set_value('outstanding_amount', flt(total - total_payments, precision('outstanding_amount')));
    
    // Update payment status
    update_payment_status(frm);
}

function update_payment_status(frm) {
    let outstanding = flt(frm.doc.outstanding_amount);
    let total = flt(frm.doc.total_amount);
    
    if (outstanding <= 0 && total > 0) {
        frm.set_value('payment_status', 'Paid');
        frm.set_value('status', 'Paid');
    } else if (outstanding >= total) {
        frm.set_value('payment_status', 'Unpaid');
        frm.set_value('status', 'Due');
    } else {
        frm.set_value('payment_status', 'Partially Paid');
        frm.set_value('status', 'Partially Paid');
    }
}

// ============================================================================
// PAYMENT FUNCTIONS
// ============================================================================

function show_payment_dialog(frm) {
    let dialog = new frappe.ui.Dialog({
        title: __('Record Payment'),
        fields: [
            {
                fieldtype: 'HTML',
                options: `
                    <div class="payment-summary">
                        <h5>Payment Summary</h5>
                        <div class="row">
                            <div class="col-sm-4">
                                <strong>Total Bill Amount:</strong><br>
                                ${format_currency(frm.doc.total_amount, frm.doc.currency)}
                            </div>
                            <div class="col-sm-4">
                                <strong>Outstanding Amount:</strong><br>
                                <span class="text-danger">
                                    ${format_currency(frm.doc.outstanding_amount, frm.doc.currency)}
                                </span>
                            </div>
                            <div class="col-sm-4">
                                <strong>Guest:</strong><br>
                                ${frm.doc.guest_name || 'Unknown'}
                            </div>
                        </div>
                    </div>
                `
            },
            {
                fieldtype: 'Section Break',
                label: __('Payment Details')
            },
            {
                fieldtype: 'Currency',
                fieldname: 'amount',
                label: __('Payment Amount'),
                reqd: 1,
                default: frm.doc.outstanding_amount,
                options: frm.doc.currency
            },
            {
                fieldtype: 'Link',
                fieldname: 'mode_of_payment',
                label: __('Mode of Payment'),
                options: 'Mode of Payment',
                reqd: 1,
                default: 'Cash'
            },
            {
                fieldtype: 'Column Break'
            },
            {
                fieldtype: 'Data',
                fieldname: 'reference_no',
                label: __('Reference No'),
                description: __('Transaction reference, cheque number, etc.')
            },
            {
                fieldtype: 'Datetime',
                fieldname: 'posting_date',
                label: __('Payment Date'),
                default: frappe.datetime.now_datetime(),
                reqd: 1
            },
            {
                fieldtype: 'Section Break'
            },
            {
                fieldtype: 'Small Text',
                fieldname: 'remarks',
                label: __('Remarks'),
                default: `Payment for Guest Bill ${frm.doc.name}`
            }
        ],
        size: 'large',
        primary_action_label: __('Record Payment'),
        primary_action: function(values) {
            if (values.amount <= 0) {
                frappe.msgprint(__('Payment amount must be greater than zero'));
                return;
            }
            
            // Call server method to add payment
            frappe.call({
                method: 'add_payment',
                doc: frm.doc,
                args: {
                    amount: values.amount,
                    mode_of_payment: values.mode_of_payment,
                    posting_date: values.posting_date,
                    reference_no: values.reference_no,
                    remarks: values.remarks
                },
                callback: function(r) {
                    if (r.message && r.message.success) {
                        frappe.show_alert({
                            message: __('Payment recorded successfully!'),
                            indicator: 'green'
                        });
                        
                        dialog.hide();
                        frm.reload_doc();
                    } else {
                        frappe.msgprint(__('Failed to record payment: {0}', [r.message.error || 'Unknown error']));
                    }
                }
            });
        }
    });
    
    dialog.show();
}

function show_payment_history(frm) {
    if (!frm.doc.table_cpim || frm.doc.table_cpim.length === 0) {
        frappe.msgprint(__('No payment history found'));
        return;
    }
    
    let total_payments = 0;
    let html = `
        <div class="payment-history">
            <div class="row mb-3">
                <div class="col-sm-8">
                    <h5>Payment History for ${frm.doc.name}</h5>
                </div>
            </div>
            <table class="table table-bordered table-striped">
                <thead class="thead-light">
                    <tr>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Mode</th>
                        <th>Reference</th>
                        <th>Remarks</th>
                    </tr>
                </thead>
                <tbody>
    `;
    
    frm.doc.table_cpim.forEach(function(payment) {
        total_payments += payment.amount || 0;
        
        html += `
            <tr>
                <td>${frappe.datetime.str_to_user(payment.posting_date)}</td>
                <td><strong>${format_currency(payment.amount, frm.doc.currency)}</strong></td>
                <td>${payment.mode_of_payment || ''}</td>
                <td>${payment.reference_no || '-'}</td>
                <td>${payment.remarks || '-'}</td>
            </tr>
        `;
    });
    
    html += `
                </tbody>
                <tfoot>
                    <tr class="font-weight-bold">
                        <td>Total Payments:</td>
                        <td><strong>${format_currency(total_payments, frm.doc.currency)}</strong></td>
                        <td colspan="3"></td>
                    </tr>
                </tfoot>
            </table>
        </div>
    `;
    
    let dialog = new frappe.ui.Dialog({
        title: __('Payment History'),
        fields: [
            {
                fieldtype: 'HTML',
                options: html
            }
        ],
        size: 'large'
    });
    
    dialog.show();
}

// ============================================================================
// ADD CHARGES FUNCTIONS
// ============================================================================

function show_add_charges_dialog(frm) {
    let dialog = new frappe.ui.Dialog({
        title: __('Add Charges'),
        fields: [
            {
                label: __('Item'),
                fieldname: 'item',
                fieldtype: 'Link',
                options: 'Item',
                reqd: 1,
                get_query: function() {
                    return {
                        filters: {
                            'is_sales_item': 1
                        }
                    };
                }
            },
            {
                label: __('Rate'),
                fieldname: 'rate',
                fieldtype: 'Currency',
                reqd: 1,
                options: frm.doc.currency
            },
            {
                label: __('Quantity'),
                fieldname: 'qty',
                fieldtype: 'Float',
                default: 1,
                reqd: 1
            },
            {
                label: __('Date'),
                fieldname: 'posting_date',
                fieldtype: 'Date',
                default: frappe.datetime.get_today(),
                reqd: 1
            },
            {
                label: __('Description'),
                fieldname: 'description',
                fieldtype: 'Small Text'
            }
        ],
        primary_action_label: __('Add Charge'),
        primary_action: function(values) {
            // Call server method to add charges
            frappe.call({
                method: 'add_charges',
                doc: frm.doc,
                args: {
                    item_code: values.item,
                    rate: values.rate,
                    qty: values.qty,
                    posting_date: values.posting_date,
                    description: values.description
                },
                callback: function(r) {
                    if (r.message && r.message.success) {
                        frappe.show_alert({
                            message: __('Charge added successfully'),
                            indicator: 'green'
                        });
                        
                        dialog.hide();
                        frm.reload_doc();
                    } else {
                        frappe.msgprint(__('Failed to add charge: {0}', [r.message.error || 'Unknown error']));
                    }
                }
            });
        }
    });
    
    // Auto-fetch item rate when item is selected
    dialog.fields_dict.item.df.onchange = function() {
        let item_code = dialog.get_value('item');
        if (item_code) {
            frappe.call({
                method: 'frappe.client.get_value',
                args: {
                    doctype: 'Item Price',
                    filters: {
                        'item_code': item_code,
                        'price_list': 'Standard Selling'
                    },
                    fieldname: 'price_list_rate'
                },
                callback: function(r) {
                    if (r.message && r.message.price_list_rate) {
                        dialog.set_value('rate', r.message.price_list_rate);
                    }
                }
            });
        }
    };
    
    dialog.show();
}

// ============================================================================
// MOVE ITEMS FUNCTIONS
// ============================================================================

function show_move_items_dialog(frm) {
    // First get moveable items
    frappe.call({
        method: 'get_moveable_items',
        doc: frm.doc,
        callback: function(r) {
            if (r.message && r.message.length > 0) {
                let moveable_items = r.message;
                display_item_selection_dialog(frm, moveable_items);
            } else {
                frappe.msgprint(__('No active items available to move'));
            }
        }
    });
}

function display_item_selection_dialog(frm, moveable_items) {
    let dialog_fields = [
        {
            fieldtype: 'Link',
            fieldname: 'target_confirmation_no',
            label: __('Target Confirmation Number'),
            options: 'Room Reservation',
            reqd: 1,
            description: __('Select the confirmation number to move items to'),
            get_query: function() {
                return {
                    filters: {
                        'docstatus': 1,
                        'status': ['!=', 'Cancelled'],
                        'name': ['!=', frm.doc.confirmation_no]
                    }
                };
            }
        },
        {
            fieldtype: 'Small Text',
            fieldname: 'move_reason',
            label: __('Reason for Move'),
            reqd: 1
        },
        {
            fieldtype: 'Section Break',
            label: __('Select Items to Move')
        }
    ];
    
    // Add checkbox for each moveable item
    if (moveable_items && moveable_items.length > 0) {
        moveable_items.forEach(function(item, index) {
            if (item && item.idx !== undefined) {
                dialog_fields.push({
                    fieldtype: 'Check',
                    fieldname: `item_${item.idx}`,
                    label: `${item.item || 'Unknown'} - ${format_currency(item.amount || 0, frm.doc.currency)}`,
                    description: `${item.description || ''} (Date: ${item.posting_date ? frappe.datetime.str_to_user(item.posting_date) : 'N/A'})`
                });
            }
        });
    }
    
    dialog_fields.push({
        fieldtype: 'Section Break'
    });
    
    dialog_fields.push({
        fieldtype: 'HTML',
        fieldname: 'warning_html',
        options: `
            <div class="alert alert-warning">
                <strong>Warning:</strong> This action will:
                <ul>
                    <li>Move selected items to the target reservation's bill</li>
                    <li>Remove items from current bill</li>
                    <li>Recalculate totals for both bills</li>
                </ul>
                This action cannot be undone.
            </div>
        `
    });
    
    let dialog = new frappe.ui.Dialog({
        title: __('Move Selected Items'),
        fields: dialog_fields,
        size: 'large',
        primary_action_label: __('Move Items'),
        primary_action: function(values) {
            if (!values.target_confirmation_no) {
                frappe.msgprint(__('Please select a confirmation number'));
                return;
            }
            
            // Get selected item indices
            let selected_items = [];
            moveable_items.forEach(function(item) {
                if (values[`item_${item.idx}`]) {
                    selected_items.push(item.idx);
                }
            });
            
            if (selected_items.length === 0) {
                frappe.msgprint(__('Please select at least one item to move'));
                return;
            }
            
            if (values.target_confirmation_no === frm.doc.confirmation_no) {
                frappe.msgprint(__('Target confirmation number cannot be the same as current one'));
                return;
            }
            
            dialog.hide();
            move_selected_items(frm, values.target_confirmation_no, selected_items, values.move_reason);
        }
    });
    
    dialog.show();
}

function move_selected_items(frm, target_confirmation_no, item_indices, move_reason) {
    frappe.show_progress(__('Moving Items...'), 30, 100, __('Processing move request'));
    
    frappe.call({
        method: 'move_items_to_bill',
        doc: frm.doc,
        args: {
            target_confirmation_no: target_confirmation_no,
            item_indices: item_indices,
            move_reason: move_reason
        },
        callback: function(r) {
            frappe.hide_progress();
            if (r.message && r.message.success) {
                let result = r.message;
                
                // Show success message
                frappe.show_alert({
                    message: __('Successfully moved {0} item(s)! Items removed from current bill.', 
                              [result.moved_items_count]),
                    indicator: 'green'
                });
                
                // Force refresh the form to show updated items table without moved items
                frm.reload_doc().then(() => {
                    // Refresh the items field specifically
                    frm.refresh_field('items');
                    
                    // Recalculate totals
                    frm.trigger('calculate_total');
                    
                    // Ask if user wants to open the target bill
                    frappe.confirm(
                        __('Items moved successfully! Do you want to open the target bill {0}?', [result.target_bill]),
                        function() {
                            frappe.set_route('Form', 'Guest Bill', result.target_bill);
                        }
                    );
                });
                
            } else {
                frappe.msgprint(__('Error moving items: {0}', [r.message.error || 'Unknown error']));
            }
        },
        error: function(r) {
            frappe.hide_progress();
            frappe.msgprint(__('Error moving items: {0}', [r.message || 'Unknown error']));
        }
    });
}

// ============================================================================
// ITEM REMOVAL FUNCTIONS
// ============================================================================

function add_remove_buttons_to_items(frm) {
    if (frm.doc.docstatus === 1 && frm.doc.items) {
        setTimeout(function() {
            frm.doc.items.forEach(function(item, idx) {
                if (item.status === 'Active') {
                    let row = frm.fields_dict.items.grid.grid_rows[idx];
                    if (row && row.wrapper) {
                        // Check if button already exists
                        if (!$(row.wrapper).find('.btn-remove-item').length) {
                            let remove_btn = $(`
                                <button class="btn-remove-item" title="Remove Item">
                                    ✕
                                </button>
                            `);
                            
                            remove_btn.click(function(e) {
                                e.preventDefault();
                                e.stopPropagation();
                                show_remove_item_dialog(frm, idx, item);
                            });
                            
                            $(row.wrapper).find('.grid-row-index').append(remove_btn);
                        }
                    }
                }
                
                // Style deleted and moved items
                if (item.status === 'Deleted') {
                    let row = frm.fields_dict.items.grid.grid_rows[idx];
                    if (row && row.wrapper) {
                        $(row.wrapper).addClass('deleted-item');
                    }
                } else if (item.status === 'Moved') {
                    let row = frm.fields_dict.items.grid.grid_rows[idx];
                    if (row && row.wrapper) {
                        $(row.wrapper).addClass('moved-item');
                    }
                }
            });
        }, 500);
    }
}

function show_remove_item_dialog(frm, item_idx, item) {
    let dialog = new frappe.ui.Dialog({
        title: __('Remove Item'),
        fields: [
            {
                fieldtype: 'HTML',
                options: `
                    <div class="alert alert-warning">
                        <strong>Are you sure you want to remove this item?</strong><br>
                        <strong>Item:</strong> ${item.item}<br>
                        <strong>Amount:</strong> ${format_currency(item.amount, frm.doc.currency)}<br>
                        <strong>Description:</strong> ${item.description || 'No description'}
                    </div>
                `
            },
            {
                fieldtype: 'Small Text',
                fieldname: 'remove_reason',
                label: __('Reason for Removal'),
                reqd: 1
            }
        ],
        primary_action_label: __('Remove Item'),
        primary_action: function(values) {
            // Call server method to remove item
            frappe.call({
                method: 'remove_item',
                doc: frm.doc,
                args: {
                    item_idx: item_idx,
                    reason: values.remove_reason
                },
                callback: function(r) {
                    if (r.message && r.message.success) {
                        frappe.show_alert({
                            message: __('Item removed successfully'),
                            indicator: 'orange'
                        });
                        
                        dialog.hide();
                        frm.reload_doc();
                    } else {
                        frappe.msgprint(__('Failed to remove item: {0}', [r.message.error || 'Unknown error']));
                    }
                }
            });
        }
    });
    
    dialog.show();
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function refresh_items_table(frm) {
    // Clear the items grid and rebuild it
    frm.fields_dict.items.grid.df.data = [];
    frm.fields_dict.items.grid.refresh();
    frm.refresh_field('items');
    
    // Update remove buttons after refresh
    setTimeout(function() {
        add_remove_buttons_to_items(frm);
    }, 500);
}

function show_financial_summary(frm) {
    if (frm.doc.confirmation_no) {
        let total_charges = flt(frm.doc.total_amount) || 0;
        let total_payments = 0;
        
        if (frm.doc.table_cpim) {
            frm.doc.table_cpim.forEach(function(payment) {
                total_payments += flt(payment.amount) || 0;
            });
        }
        
        let balance = total_charges - total_payments;
        
        let html = `
            <div class="financial-summary">
                <h5><i class="fa fa-credit-card"></i> Financial Summary</h5>
                <div class="row">
                    <div class="col-sm-3">
                        <strong>Total Charges:</strong><br>
                        <span style="font-size: 18px;">${format_currency(total_charges, frm.doc.currency)}</span>
                    </div>
                    <div class="col-sm-3">
                        <strong>Total Payments:</strong><br>
                        <span style="font-size: 18px;">${format_currency(total_payments, frm.doc.currency)}</span>
                    </div>
                    <div class="col-sm-3">
                        <strong>Outstanding:</strong><br>
                        <span style="font-size: 18px; ${balance > 0 ? 'color: #ff6b6b;' : 'color: #51cf66;'}">
                            ${format_currency(balance, frm.doc.currency)}
                        </span>
                    </div>
                    <div class="col-sm-3">
                        <strong>Status:</strong><br>
                        <span style="font-size: 14px;">${frm.doc.payment_status || 'Unknown'}</span>
                    </div>
                </div>
            </div>
        `;
        
        frm.dashboard.add_section(html, __('Financial Summary'));
    }
}

function set_status_indicator(frm) {
    if (frm.doc.status) {
        let indicator_map = {
            'Due': 'orange',
            'Partially Paid': 'blue',
            'Paid': 'green',
            'Cancelled': 'red',
            'Moved': 'yellow'
        };
        
        frm.dashboard.set_headline_alert(
            `<div class="indicator ${indicator_map[frm.doc.status]}">
                Status: ${frm.doc.status}
            </div>`
        );
    }
}