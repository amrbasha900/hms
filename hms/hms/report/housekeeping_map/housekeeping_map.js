// Copyright (c) 2025, Amr Basha and contributors
// For license information, please see license.txt

frappe.query_reports["Housekeeping Map"] = {
    "filters": [
        {
            "fieldname": "from_date",
            "label": __("From Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.get_today(),
            "reqd": 1
        },
        {
            "fieldname": "to_date",
            "label": __("To Date"),
            "fieldtype": "Date",
            "default": frappe.datetime.add_days(frappe.datetime.get_today(), 6),
            "reqd": 1
        },
        {
            "fieldname": "room_type",
            "label": __("Room Type"),
            "fieldtype": "Link",
            "options": "Room Type"
        }
    ],
    
    onload: function(report) {
        report.page.add_inner_button(__("Refresh"), function() {
            report.refresh();
        });
        
        // Add custom CSS for the housekeeping map
        if (!document.getElementById('housekeeping-map-styles')) {
            let style = document.createElement('style');
            style.id = 'housekeeping-map-styles';
            style.innerHTML = `
                .housekeeping-map .dt-cell {
                    text-align: center !important;
                    font-weight: bold;
                    border: 1px solid #ddd;
                    min-width: 100px;
                }
                .status-available {
                    background-color: #f8f9fa !important;
                    color: #6c757d;
                }
                .status-checkin {
                    background-color: #d4edda !important;
                    color: #155724;
                }
                .status-pending {
                    background-color: #fff3cd !important;
                    color: #856404;
                }
                .status-checkout {
                    background-color: #f8d7da !important;
                    color: #721c24;
                }
                .status-back-to-back {
                    background: linear-gradient(45deg, #f8d7da 50%, #fff3cd 50%) !important;
                    color: #721c24;
                    font-size: 11px;
                    line-height: 1.2;
                }
                .status-day-use {
                    background: linear-gradient(90deg, #d1ecf1 50%, #bee5eb 50%) !important;
                    color: #0c5460;
                    font-size: 11px;
                    line-height: 1.2;
                    position: relative;
                }
                .status-day-use::before {
                    content: '';
                    position: absolute;
                    top: 0;
                    left: 50%;
                    width: 1px;
                    height: 100%;
                    background-color: #0c5460;
                    opacity: 0.3;
                }
                .status-maintenance {
                    background-color: #343a40 !important;
                    color: #ffffff;
                }
                .room-name {
                    background-color: #f8f9fa !important;
                    font-weight: bold;
                    color: #495057;
                }
                .date-header {
                    background-color: #e9ecef !important;
                    font-weight: bold;
                    color: #495057;
                    writing-mode: vertical-rl;
                    text-orientation: mixed;
                }
                .day-use-content {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    height: 100%;
                    padding: 2px;
                }
                .day-use-content .day-use-label {
                    font-size: 9px;
                    font-weight: bold;
                    margin-bottom: 1px;
                    opacity: 0.8;
                }
                .day-use-content .guest-name {
                    font-size: 10px;
                    font-weight: normal;
                }
            `;
            document.head.appendChild(style);
        }
    },
    
    "formatter": function(value, row, column, data, default_formatter) {
        value = default_formatter(value, row, column, data);
        
        // Apply room name styling
        if (column.fieldname === "room") {
            return `<div class="room-name">${value || ''}</div>`;
        }
        
        // Apply date column styling
        if (column.fieldname && column.fieldname.startsWith("date_")) {
            let status = data[column.fieldname + "_status"];
            let guest_name = data[column.fieldname + "_guest"];
            let reservation_id = data[column.fieldname + "_reservation"];
            
            let display_text = "";
            let css_class = "status-available";
            
            if (status && guest_name) {
                // Get the base URL
                let base_url = window.location.origin;
                
                switch(status) {
                    case "Check-In":
                        css_class = "status-checkin";
                        display_text = `<a href="${base_url}/app/room-reservation/${reservation_id}" target="_blank" style="color: inherit; text-decoration: none;">${guest_name.split(' ')[0]}</a>`;
                        break;
                    case "Pending":
                        css_class = "status-pending";
                        display_text = `<a href="${base_url}/app/room-reservation/${reservation_id}" target="_blank" style="color: inherit; text-decoration: none;">${guest_name.split(' ')[0]}</a>`;
                        break;
                    case "Check-Out":
                        css_class = "status-checkout";
                        display_text = `<a href="${base_url}/app/room-reservation/${reservation_id}" target="_blank" style="color: inherit; text-decoration: none;">${guest_name.split(' ')[0]}</a>`;
                        break;
                    case "Back-to-Back":
                        css_class = "status-back-to-back";
                        // Split the combined guest names and reservation IDs
                        let guests = guest_name.split(' / ');
                        let reservations = reservation_id.split(' / ');
                        let first_names = guests.map((name, index) => {
                            return `<a href="${base_url}/app/room-reservation/${reservations[index]}" target="_blank" style="color: inherit; text-decoration: none;">${name.split(' ')[0]}</a>`;
                        });
                        display_text = first_names.join('<br>');
                        break;
                    case "Day-Use":
                        css_class = "status-day-use";
                        let day_use_guest = data[column.fieldname + "_day_use_guest"];
                        display_text = `<div class="day-use-content">
                            <div class="day-use-label">DAY USE</div>
                            <div class="guest-name">
                                <a href="${base_url}/app/room-reservation/${reservation_id}" target="_blank" style="color: inherit; text-decoration: none;">${day_use_guest.split(' ')[0]}</a>
                            </div>
                        </div>`;
                        break;
                    case "Maintenance":
                        css_class = "status-maintenance";
                        // Show maintenance reason instead of guest name
                        let maintenance_reason = data[column.fieldname + "_maintenance_reason"] || guest_name;
                        display_text = maintenance_reason;
                        break;
                    default:
                        css_class = "status-available";
                        display_text = "Available";
                }
            } else {
                display_text = "Available";
            }
            
            let title = "";
            if (reservation_id && guest_name) {
                if (status === "Back-to-Back") {
                    let checkout_guest = data[column.fieldname + "_checkout_guest"];
                    let checkin_guest = data[column.fieldname + "_checkin_guest"];
                    let checkout_status = data[column.fieldname + "_checkout_status"];
                    let checkin_status = data[column.fieldname + "_checkin_status"];
                    title = `Back-to-Back Reservations:\\nCheckout: ${checkout_guest} (${checkout_status})\\nCheckin: ${checkin_guest} (${checkin_status})\\nReservations: ${reservation_id}\\n\\nClick guest name to open reservation in new tab`;
                } else if (status === "Day-Use") {
                    let day_use_guest = data[column.fieldname + "_day_use_guest"];
                    title = `Day-Use Reservation:\\nGuest: ${day_use_guest}\\nReservation: ${reservation_id}\\nArrival & Departure: Same Day\\n\\nClick guest name to open reservation in new tab`;
                } else if (status === "Maintenance") {
                    let maintenance_reason = data[column.fieldname + "_maintenance_reason"] || guest_name;
                    title = `Room Under Maintenance:\\nReason: ${maintenance_reason}\\nRoom not available for booking`;
                } else {
                    title = `Reservation: ${reservation_id}\\nGuest: ${guest_name}\\nStatus: ${status}\\n\\nClick guest name to open reservation in new tab`;
                }
            } else if (status === "Maintenance") {
                let maintenance_reason = data[column.fieldname + "_maintenance_reason"] || guest_name;
                title = `Room Under Maintenance:\\nReason: ${maintenance_reason}\\nRoom not available for booking`;
            }
            
            return `<div class="${css_class}" title="${title}">${display_text}</div>`;
        }
        
        return value;
    },
    
    after_datatable_render: function(datatable_obj) {
        // Add the housekeeping-map class to the datatable wrapper
        $(datatable_obj.wrapper).addClass('housekeeping-map');
        
        // Make header cells for dates vertical
        $(datatable_obj.wrapper).find('th').each(function() {
            let $th = $(this);
            let text = $th.text();
            if (text && text.match(/^\d{2}\/\d{2}/)) {
                $th.addClass('date-header');
            }
        });
        
        // Add hover effect for hyperlinks
        $(datatable_obj.wrapper).find('a[href*="Room Reservation"]').hover(
            function() {
                $(this).css('text-decoration', 'underline');
            },
            function() {
                $(this).css('text-decoration', 'none');
            }
        );
    }
};