# Copyright (c) 2025, Amr Basha and contributors
# For license information, please see license.txt

import frappe
from frappe import _


def on_trash_room_reservation(doc, method):
    """
    Hook function to handle Room Reservation deletion
    This function is called before a Room Reservation is deleted
    """
    try:
        # Get associated guest bill
        guest_bill_name = frappe.db.get_value("Guest Bill", {"confirmation_no": doc.name}, "name")
        
        if guest_bill_name:
            # Delete the guest bill first
            guest_bill_doc = frappe.get_doc("Guest Bill", guest_bill_name)
            
            # Cancel if submitted
            if guest_bill_doc.docstatus == 1:
                guest_bill_doc.cancel()
            
            # Delete the guest bill
            frappe.delete_doc("Guest Bill", guest_bill_name, force=1)
            
            frappe.msgprint(_("Associated Guest Bill {0} has been deleted").format(guest_bill_name))
            
    except Exception as e:
        frappe.log_error(
            title="Error deleting associated Guest Bill", 
            message=f"Error deleting Guest Bill for Room Reservation {doc.name}: {str(e)}"
        )
        # Don't prevent the reservation deletion, just log the error
        pass


@frappe.whitelist()
def cancel_and_delete_room_reservation(reservation_name):
    """
    API method to safely cancel and delete a Room Reservation with its Guest Bill
    """
    try:
        # Check if reservation exists
        if not frappe.db.exists("Room Reservation", reservation_name):
            return {"status": "error", "message": "Room Reservation not found"}
        
        reservation_doc = frappe.get_doc("Room Reservation", reservation_name)
        
        # Get associated guest bill
        guest_bill_name = frappe.db.get_value("Guest Bill", {"confirmation_no": reservation_name}, "name")
        
        # Handle guest bill first
        if guest_bill_name:
            try:
                guest_bill_doc = frappe.get_doc("Guest Bill", guest_bill_name)
                
                # Cancel if submitted
                if guest_bill_doc.docstatus == 1:
                    guest_bill_doc.cancel()
                
                # Delete the guest bill
                frappe.delete_doc("Guest Bill", guest_bill_name, force=1)
                
            except Exception as e:
                frappe.log_error(
                    title="Error handling Guest Bill during reservation deletion", 
                    message=f"Error with Guest Bill {guest_bill_name}: {str(e)}"
                )
                return {
                    "status": "error", 
                    "message": f"Error handling associated Guest Bill: {str(e)}"
                }
        
        # Handle room reservation
        try:
            # Cancel if submitted
            if reservation_doc.docstatus == 1:
                reservation_doc.cancel()
            
            # Delete the reservation
            frappe.delete_doc("Room Reservation", reservation_name, force=1)
            frappe.db.commit()
            
            message = f"Room Reservation {reservation_name} deleted successfully"
            if guest_bill_name:
                message += f" along with Guest Bill {guest_bill_name}"
            
            return {"status": "success", "message": message}
            
        except Exception as e:
            # If deletion fails, just cancel
            try:
                if reservation_doc.docstatus == 1:
                    reservation_doc.cancel()
                elif reservation_doc.docstatus == 0:
                    reservation_doc.db_set('status', 'Cancelled')
                
                frappe.db.commit()
                
                return {
                    "status": "partial_success", 
                    "message": f"Room Reservation {reservation_name} cancelled but could not be deleted: {str(e)}"
                }
                
            except Exception as cancel_error:
                frappe.log_error(
                    title="Error cancelling Room Reservation", 
                    message=f"Could not cancel reservation {reservation_name}: {str(cancel_error)}"
                )
                return {
                    "status": "error", 
                    "message": f"Error processing reservation: {str(cancel_error)}"
                }
        
    except Exception as e:
        frappe.log_error(
            title="Error in cancel_and_delete_room_reservation", 
            message=f"Unexpected error processing {reservation_name}: {str(e)}"
        )
        return {"status": "error", "message": f"Unexpected error: {str(e)}"}


@frappe.whitelist()
def get_room_reservation_guest_bill(reservation_name):
    """
    Get the Guest Bill associated with a Room Reservation
    """
    try:
        guest_bill_name = frappe.db.get_value("Guest Bill", {"confirmation_no": reservation_name}, "name")
        
        if guest_bill_name:
            guest_bill_doc = frappe.get_doc("Guest Bill", guest_bill_name)
            return {
                "status": "success",
                "guest_bill": {
                    "name": guest_bill_doc.name,
                    "guest_name": guest_bill_doc.guest_name,
                    "total_amount": guest_bill_doc.total_amount,
                    "status": guest_bill_doc.status,
                    "docstatus": guest_bill_doc.docstatus
                }
            }
        else:
            return {"status": "not_found", "message": "No Guest Bill found for this reservation"}
            
    except Exception as e:
        frappe.log_error(
            title="Error getting Guest Bill", 
            message=f"Error getting Guest Bill for reservation {reservation_name}: {str(e)}"
        )
        return {"status": "error", "message": str(e)}