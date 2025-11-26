# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from datetime import datetime, timedelta
from frappe.utils import formatdate, getdate, add_days

def execute(filters=None):
    if not filters:
        filters = {}
    
    # Set default values
    if not filters.get("from_date"):
        filters["from_date"] = frappe.utils.today()
    if not filters.get("to_date"):
        filters["to_date"] = frappe.utils.add_days(frappe.utils.today(), 6)
    
    columns = get_columns(filters)
    data = get_data(filters)
    return columns, data

def get_columns(filters):
    columns = [
        {
            "label": _("Room"),
            "fieldname": "room",
            "fieldtype": "Link",
            "options": "Room",
            "width": 120
        }
    ]
    
    # Generate date columns based on from_date and to_date
    from_date = getdate(filters.get("from_date"))
    to_date = getdate(filters.get("to_date"))
    
    current_date = from_date
    i = 0
    while current_date <= to_date:
        date_str = formatdate(current_date, "dd/MM")
        day_name = current_date.strftime("%a")
        
        columns.append({
            "label": f"{date_str}<br>{day_name}",
            "fieldname": f"date_{i}",
            "fieldtype": "Data",
            "width": 80
        })
        
        current_date = add_days(current_date, 1)
        i += 1
    
    return columns

def get_data(filters):
    # Get all rooms with their status information
    room_conditions = ""
    if filters.get("room_type"):
        room_conditions = f"WHERE room_type = '{filters.get('room_type')}'"
    
    rooms = frappe.db.sql(f"""
        SELECT name, room_type
        FROM `tabRoom`
        {room_conditions}
        ORDER BY room_type, name
    """, as_dict=1)
    
    # Get room status information (maintenance/issues)
    from_date = getdate(filters.get("from_date"))
    to_date = getdate(filters.get("to_date"))
    
    room_status_data = frappe.db.sql("""
        SELECT 
            rs.parent as room,
            rs.from_date,
            rs.to_date,
            rs.reason
        FROM 
            `tabRoom Status` rs
        WHERE 
            rs.docstatus = 0
            AND (
                (DATE(rs.from_date) <= %s AND DATE(rs.to_date) >= %s)
                OR (DATE(rs.from_date) BETWEEN %s AND %s)
                OR (DATE(rs.to_date) BETWEEN %s AND %s)
            )
        ORDER BY 
            rs.parent, rs.from_date
    """, (to_date, from_date, from_date, to_date, from_date, to_date), as_dict=1)
    
    # Get reservations for the date range
    reservations = frappe.db.sql("""
        SELECT 
            rr.name as reservation_id,
            rr.room,
            rr.guest_name,
            rr.status,
            DATE(rr.arrival_date) as arrival_date,
            DATE(rr.departure_date) as departure_date
        FROM 
            `tabRoom Reservation` rr
        WHERE 
            rr.docstatus = 1
            AND rr.status != 'Cancelled'
            AND (
                (DATE(rr.arrival_date) <= %s AND DATE(rr.departure_date) >= %s)
                OR (DATE(rr.arrival_date) BETWEEN %s AND %s)
                OR (DATE(rr.departure_date) BETWEEN %s AND %s)
            )
        ORDER BY 
            rr.room, rr.arrival_date
    """, (to_date, from_date, from_date, to_date, from_date, to_date), as_dict=1)
    
    # Calculate total days
    total_days = (to_date - from_date).days + 1
    
    # Create room status mapping
    room_status_map = {}
    for status_entry in room_status_data:
        room = status_entry.room
        if room not in room_status_map:
            room_status_map[room] = []
        
        status_from = getdate(status_entry.from_date)
        status_to = getdate(status_entry.to_date)
        
        # Fix date logic if to_date is before from_date (seems like data error in your example)
        if status_to < status_from:
            status_from, status_to = status_to, status_from
        
        room_status_map[room].append({
            "from_date": status_from,
            "to_date": status_to,
            "reason": status_entry.reason
        })
    
    # Create a mapping of room -> date -> reservation info
    room_date_map = {}
    
    # First pass: Add all reservations to their respective dates
    for reservation in reservations:
        room = reservation.room
        if room not in room_date_map:
            room_date_map[room] = {}
        
        arrival_date = getdate(reservation.arrival_date)
        departure_date = getdate(reservation.departure_date)
        
        # Check if this is a day-use reservation (arrival and departure on same day)
        is_day_use = arrival_date == departure_date
        
        if is_day_use:
            # Handle day-use reservation
            if arrival_date >= from_date and arrival_date <= to_date:
                day_index = (arrival_date - from_date).days
                if 0 <= day_index < total_days:
                    date_key = f"date_{day_index}"
                    
                    if date_key not in room_date_map[room]:
                        room_date_map[room][date_key] = []
                    
                    room_date_map[room][date_key].append({
                        "status": "Day-Use",
                        "guest_name": reservation.guest_name,
                        "reservation_id": reservation.reservation_id,
                        "arrival_date": arrival_date,
                        "departure_date": departure_date,
                        "is_day_use": True
                    })
        else:
            # Handle regular reservations
            for i in range(total_days):
                check_date = add_days(from_date, i)
                date_key = f"date_{i}"
                
                # Check if this date falls within the reservation period
                if check_date >= arrival_date and check_date < departure_date:
                    if date_key not in room_date_map[room]:
                        room_date_map[room][date_key] = []
                    
                    room_date_map[room][date_key].append({
                        "status": reservation.status,
                        "guest_name": reservation.guest_name,
                        "reservation_id": reservation.reservation_id,
                        "arrival_date": arrival_date,
                        "departure_date": departure_date
                    })
    
    # Second pass: Check for back-to-back reservations on departure dates
    for reservation in reservations:
        room = reservation.room
        departure_date = getdate(reservation.departure_date)
        arrival_date = getdate(reservation.arrival_date)
        
        # Skip day-use reservations as they're already handled
        if arrival_date == departure_date:
            continue
        
        # Check if departure date falls within our date range
        if departure_date >= from_date and departure_date <= to_date:
            # Calculate which date index this departure falls on
            departure_day_index = (departure_date - from_date).days
            if 0 <= departure_day_index < total_days:
                date_key = f"date_{departure_day_index}"
                
                # Check if there's an arrival on the same day
                for other_reservation in reservations:
                    other_arrival = getdate(other_reservation.arrival_date)
                    other_departure = getdate(other_reservation.departure_date)
                    
                    # Skip day-use reservations and same reservation
                    if (other_arrival == other_departure or 
                        other_reservation.reservation_id == reservation.reservation_id):
                        continue
                    
                    if (other_reservation.room == room and other_arrival == departure_date):
                        # Found back-to-back! Add both to this date
                        if room not in room_date_map:
                            room_date_map[room] = {}
                        if date_key not in room_date_map[room]:
                            room_date_map[room][date_key] = []
                        
                        # Add departure guest
                        departure_guest = {
                            "status": "Check-Out",
                            "guest_name": reservation.guest_name,
                            "reservation_id": reservation.reservation_id,
                            "is_departure": True
                        }
                        
                        # Add arrival guest  
                        arrival_guest = {
                            "status": other_reservation.status,
                            "guest_name": other_reservation.guest_name,
                            "reservation_id": other_reservation.reservation_id,
                            "is_arrival": True
                        }
                        
                        # Clear existing and add back-to-back
                        room_date_map[room][date_key] = [departure_guest, arrival_guest]
    
    # Build the data rows
    data = []
    for room in rooms:
        row = {"room": room.name}
        
        for i in range(total_days):
            date_field = f"date_{i}"
            room_name = room.name
            check_date = add_days(from_date, i)
            
            # First check if room has maintenance status for this date
            is_maintenance = False
            maintenance_reason = ""
            if room_name in room_status_map:
                for status_entry in room_status_map[room_name]:
                    if check_date >= status_entry["from_date"] and check_date <= status_entry["to_date"]:
                        is_maintenance = True
                        maintenance_reason = status_entry["reason"]
                        break
            
            if is_maintenance:
                # Room is under maintenance - show black
                row[date_field] = "Maintenance"
                row[f"{date_field}_status"] = "Maintenance"
                row[f"{date_field}_guest"] = maintenance_reason
                row[f"{date_field}_reservation"] = ""
                row[f"{date_field}_maintenance_reason"] = maintenance_reason
            elif room_name in room_date_map and date_field in room_date_map[room_name]:
                # Room has reservations
                reservations_for_date = room_date_map[room_name][date_field]
                
                # Check if any reservation is day-use
                day_use_reservations = [r for r in reservations_for_date if r.get('is_day_use')]
                back_to_back_departures = [r for r in reservations_for_date if r.get('is_departure')]
                back_to_back_arrivals = [r for r in reservations_for_date if r.get('is_arrival')]
                
                if day_use_reservations:
                    # Handle day-use reservations
                    day_use_res = day_use_reservations[0]  # Take first if multiple
                    row[date_field] = "Day-Use"
                    row[f"{date_field}_status"] = "Day-Use"
                    row[f"{date_field}_guest"] = day_use_res["guest_name"]
                    row[f"{date_field}_reservation"] = day_use_res["reservation_id"]
                    row[f"{date_field}_day_use_guest"] = day_use_res["guest_name"]
                elif len(reservations_for_date) > 1 and back_to_back_departures and back_to_back_arrivals:
                    # Back-to-back reservations
                    departure_res = back_to_back_departures[0]
                    arrival_res = back_to_back_arrivals[0]
                    
                    row[date_field] = "Back-to-Back"
                    row[f"{date_field}_status"] = "Back-to-Back"
                    row[f"{date_field}_guest"] = f"{departure_res['guest_name']} / {arrival_res['guest_name']}"
                    row[f"{date_field}_reservation"] = f"{departure_res['reservation_id']} / {arrival_res['reservation_id']}"
                    row[f"{date_field}_checkout_guest"] = departure_res['guest_name']
                    row[f"{date_field}_checkin_guest"] = arrival_res['guest_name']
                    row[f"{date_field}_checkout_status"] = departure_res['status']
                    row[f"{date_field}_checkin_status"] = arrival_res['status']
                else:
                    # Single reservation
                    reservation_info = reservations_for_date[0]
                    row[date_field] = reservation_info["status"]
                    row[f"{date_field}_status"] = reservation_info["status"]
                    row[f"{date_field}_guest"] = reservation_info["guest_name"]
                    row[f"{date_field}_reservation"] = reservation_info["reservation_id"]
            else:
                # Room is available
                row[date_field] = "Available"
                row[f"{date_field}_status"] = "Available"
                row[f"{date_field}_guest"] = ""
                row[f"{date_field}_reservation"] = ""
        
        data.append(row)
    
    return data