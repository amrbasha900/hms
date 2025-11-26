// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.ui.form.on("Group Reservation", {
    refresh(frm) {
        // Add custom button for updating room reservations
        if (frm.doc.name && !frm.doc.__islocal) {
            frm.add_custom_button(__('Update Room Reservations'), function() {
                // Validate before updating
                if (!frm.doc.rooms_table || frm.doc.rooms_table.length === 0) {
                    frappe.msgprint(__('Please add at least one room before updating reservations.'));
                    return;
                }
                
                // Check for any rooms without room selection
                let incomplete_rooms = frm.doc.rooms_table.filter(room => !room.room);
                if (incomplete_rooms.length > 0) {
                    frappe.msgprint(__('Please select rooms for all rows in the rooms table.'));
                    return;
                }
                
                frappe.confirm(
                    __('This will update all room reservations based on the current rooms table. Any removed rooms will have their reservations cancelled and deleted. Are you sure?'),
                    function() {
                        frappe.call({
                            method: 'hms.hms.doctype.group_reservation.group_reservation.update_room_reservations',
                            args: {
                                group_reservation_name: frm.doc.name
                            },
                            freeze: true,
                            freeze_message: __('Updating Room Reservations...'),
                            callback: function(r) {
                                if (r.message && r.message.status === 'success') {
                                    frappe.show_alert({
                                        message: r.message.message,
                                        indicator: 'green'
                                    });
                                    frm.reload_doc();
                                }
                            }
                        });
                    }
                );
            }).addClass('btn-primary');
        }
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            frm.add_custom_button(__('Sync from Room Reservations'), function() {
                sync_from_room_reservations(frm);
            }).addClass('btn-secondary');
        }
    },
    
    arrival_date: function(frm) {
        calculate_nights(frm);
        // Update all room amounts when main dates change
        update_all_room_amounts(frm);
        
        // Auto-sync changes without deletion if document is processed
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            auto_sync_room_changes(frm);
        }
    },
    
    departure_date: function(frm) {
        calculate_nights(frm);
        // Update all room amounts when main dates change
        update_all_room_amounts(frm);
        
        // Auto-sync changes without deletion if document is processed
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            auto_sync_room_changes(frm);
        }
    },
    
    number_of_rooms: function(frm) {
        validate_room_count(frm);
        calculate_total_nights(frm);
    }
});

// Child table events
frappe.ui.form.on("Group Reservation Room", {
    room_type: function(frm, cdt, cdn) {
        var row = locals[cdt][cdn];
        // Clear room when room type changes
        frappe.model.set_value(cdt, cdn, 'room', '');
        
        // Set query for rooms based on selected room type in this row
        frm.fields_dict.rooms_table.grid.get_field('room').get_query = function(doc, cdt, cdn) {
            var child = locals[cdt][cdn];
            return {
                filters: {
                    'room_type': child.room_type,
                    'is_meeting_room': 0
                }
            };
        };
    },
    
    room: function(frm, cdt, cdn) {
        var row = locals[cdt][cdn];
        if (row.room) {
            // Check for duplicate rooms
            var duplicate = false;
            frm.doc.rooms_table.forEach(function(room_row) {
                if (room_row.name !== cdn && room_row.room === row.room) {
                    duplicate = true;
                }
            });
            
            if (duplicate) {
                frappe.msgprint(__('This room is already selected. Please choose a different room.'));
                frappe.model.set_value(cdt, cdn, 'room', '');
                return;
            }
            
            // Validate room count
            validate_room_count(frm);
        }
    },
    
    room_rate: function(frm, cdt, cdn) {
        calculate_room_amount(frm, cdt, cdn);
    },
    
    arrival_date: function(frm, cdt, cdn) {
        calculate_room_amount(frm, cdt, cdn);
        validate_room_dates(frm, cdt, cdn);
        
        // Show alert about changes if document is saved and processed
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            frappe.show_alert({
                message: __('Room dates updated. Click "Update Room Reservations" to sync changes.'),
                indicator: 'blue'
            });
        }
    },
    
    departure_date: function(frm, cdt, cdn) {
        calculate_room_amount(frm, cdt, cdn);
        validate_room_dates(frm, cdt, cdn);
        
        // Show alert about changes if document is saved and processed
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            frappe.show_alert({
                message: __('Room dates updated. Click "Update Room Reservations" to sync changes.'),
                indicator: 'blue'
            });
        }
    },
    
    rooms_table_add: function(frm) {
        // Automatically increment number_of_rooms when a row is added
        let current_count = frm.doc.rooms_table ? frm.doc.rooms_table.length : 0;
        frm.set_value('number_of_rooms', current_count);
        
        validate_room_count(frm);
        calculate_total_nights(frm);
        
        // Show alert about room reservation sync
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            frappe.show_alert({
                message: __('Room row added. Click "Update Room Reservations" to sync changes.'),
                indicator: 'blue'
            });
        }
    },
    
    rooms_table_remove: function(frm) {
        // Automatically decrement number_of_rooms when a row is removed
        let current_count = frm.doc.rooms_table ? frm.doc.rooms_table.length : 0;
        frm.set_value('number_of_rooms', current_count);
        
        calculate_total_amount(frm);
        calculate_total_nights(frm);
        
        // Show warning about room reservation impact - only for row removal
        if (frm.doc.name && !frm.doc.__islocal && frm.doc.status === 'Processed') {
            frappe.show_alert({
                message: __('Room removed. Click "Update Room Reservations" to delete associated reservation.'),
                indicator: 'orange'
            });
        }
    }
});

function calculate_nights(frm) {
    if (frm.doc.arrival_date && frm.doc.departure_date) {
        // Convert datetime strings to Date objects
        let arrival = new Date(frm.doc.arrival_date);
        let departure = new Date(frm.doc.departure_date);
        
        // Check if departure is after arrival
        if (departure <= arrival) {
            frappe.msgprint(__('Departure date must be after arrival date'));
            frm.set_value('number_of_nights', 0);
            return;
        }
        
        // Calculate difference in days
        let timeDiff = departure.getTime() - arrival.getTime();
        let nights = Math.ceil(timeDiff / (1000 * 3600 * 24));
        
        frm.set_value('number_of_nights', nights);
        
        // Calculate total nights for all rooms
        calculate_total_nights(frm);
        
        // Recalculate total amount after setting nights
        calculate_total_amount(frm);
    }
}

function validate_room_count(frm) {
    if (frm.doc.rooms_table && frm.doc.number_of_rooms) {
        if (frm.doc.rooms_table.length > frm.doc.number_of_rooms) {
            frappe.msgprint(__('Number of selected rooms cannot exceed the specified number of rooms ({0})', [frm.doc.number_of_rooms]));
            
            // Remove excess rows
            while (frm.doc.rooms_table.length > frm.doc.number_of_rooms) {
                frm.get_field('rooms_table').grid.grid_rows[frm.doc.rooms_table.length - 1].remove();
            }
            frm.refresh_field('rooms_table');
        }
    }
}

function calculate_room_amount(frm, cdt, cdn) {
    var row = locals[cdt][cdn];
    var nights = 0;
    
    // Calculate nights based on room-specific dates or main dates
    if (row.arrival_date && row.departure_date) {
        let arrival = new Date(row.arrival_date);
        let departure = new Date(row.departure_date);
        
        if (departure > arrival) {
            let timeDiff = departure.getTime() - arrival.getTime();
            nights = Math.ceil(timeDiff / (1000 * 3600 * 24));
        }
    } else if (frm.doc.number_of_nights) {
        nights = frm.doc.number_of_nights;
    }
    
    // Calculate amount - handle zero rate properly
    let amount = 0;
    if (row.room_rate !== undefined && nights > 0) {
        amount = row.room_rate * nights;
    }
    
    frappe.model.set_value(cdt, cdn, 'amount', amount);
    
    // Recalculate total amount
    setTimeout(() => {
        calculate_total_amount(frm);
    }, 100);
}

function update_all_room_amounts(frm) {
    // Update amounts for all rooms when main dates change
    if (frm.doc.rooms_table) {
        frm.doc.rooms_table.forEach(function(room) {
            if (room.room_rate !== undefined) {
                calculate_room_amount(frm, room.doctype, room.name);
            }
        });
    }
}

function validate_room_dates(frm, cdt, cdn) {
    var row = locals[cdt][cdn];
    
    if (row.arrival_date && row.departure_date) {
        let arrival = new Date(row.arrival_date);
        let departure = new Date(row.departure_date);
        
        if (departure <= arrival) {
            frappe.msgprint(__('Room departure date must be after arrival date'));
            frappe.model.set_value(cdt, cdn, 'departure_date', '');
            return;
        }
    }
}

function calculate_total_nights(frm) {
    let total_nights = 0;
    
    if (frm.doc.rooms_table) {
        // Calculate total nights based on individual room dates
        frm.doc.rooms_table.forEach(function(room) {
            var nights = 0;
            
            // Calculate nights based on room-specific dates or main dates
            if (room.arrival_date && room.departure_date) {
                let arrival = new Date(room.arrival_date);
                let departure = new Date(room.departure_date);
                
                if (departure > arrival) {
                    let timeDiff = departure.getTime() - arrival.getTime();
                    nights = Math.ceil(timeDiff / (1000 * 3600 * 24));
                }
            } else if (frm.doc.number_of_nights) {
                nights = frm.doc.number_of_nights;
            }
            
            total_nights += nights;
        });
        
        frm.set_value('total_number_of_nights', total_nights);
    } else if (frm.doc.number_of_nights && frm.doc.number_of_rooms) {
        // Fallback to number_of_rooms if rooms_table is empty
        let total_nights = frm.doc.number_of_nights * frm.doc.number_of_rooms;
        frm.set_value('total_number_of_nights', total_nights);
    }
}

function calculate_total_amount(frm) {
    let total = 0;
    
    if (frm.doc.rooms_table) {
        frm.doc.rooms_table.forEach(function(room) {
            var nights = 0;
            
            // Calculate nights based on room-specific dates or main dates
            if (room.arrival_date && room.departure_date) {
                let arrival = new Date(room.arrival_date);
                let departure = new Date(room.departure_date);
                
                if (departure > arrival) {
                    let timeDiff = departure.getTime() - arrival.getTime();
                    nights = Math.ceil(timeDiff / (1000 * 3600 * 24));
                }
            } else if (frm.doc.number_of_nights) {
                nights = frm.doc.number_of_nights;
            }
            
            // Calculate amount for each room
            let room_amount = 0;
            if (room.room_rate !== undefined && nights > 0) {
                room_amount = room.room_rate * nights;
            }
            
            // Update the room amount field
            frappe.model.set_value(room.doctype, room.name, 'amount', room_amount);
            total += room_amount;
        });
    }
    
    frm.set_value('total_amount', total);
}

function auto_sync_room_changes(frm) {
    // Debounced auto-sync to avoid too many calls
    if (frm.auto_sync_timeout) {
        clearTimeout(frm.auto_sync_timeout);
    }
    
    frm.auto_sync_timeout = setTimeout(() => {
        frappe.call({
            method: 'hms.hms.doctype.group_reservation.group_reservation.sync_room_changes_only',
            args: {
                group_reservation_name: frm.doc.name
            },
            freeze: false,
            callback: function(r) {
                if (r.message && r.message.status === 'success') {
                    frappe.show_alert({
                        message: __('Room reservations synced automatically'),
                        indicator: 'green'
                    });
                } else if (r.message && r.message.status === 'error') {
                    frappe.show_alert({
                        message: __('Auto-sync failed: ') + r.message.message,
                        indicator: 'red'
                    });
                }
            }
        });
    }, 2000); // 2 second delay to batch changes
}
function sync_from_room_reservations(frm) {
    frappe.confirm(
        __('This will update the rooms table with current data from Room Reservations. Continue?'),
        function() {
            frappe.call({
                method: 'hms.hms.doctype.group_reservation.group_reservation.sync_group_reservation_from_room_changes',
                args: {
                    group_reservation_name: frm.doc.name
                },
                freeze: true,
                freeze_message: __('Syncing from Room Reservations...'),
                callback: function(r) {
                    if (r.message && r.message.success) {
                        frappe.show_alert({
                            message: r.message.message,
                            indicator: 'green'
                        });
                        frm.reload_doc();
                    } else {
                        frappe.msgprint({
                            title: __('Sync Error'),
                            message: r.message ? r.message.error : __('Failed to sync from Room Reservations'),
                            indicator: 'red'
                        });
                    }
                }
            });
        }
    );
}