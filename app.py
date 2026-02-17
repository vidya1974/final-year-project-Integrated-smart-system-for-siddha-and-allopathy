import os
import re
import json
from datetime import datetime
from flask import Flask, request, jsonify, send_from_directory
from twilio.twiml.messaging_response import MessagingResponse # Use this for replies
from twilio.rest import Client
from flask_cors import CORS
from dotenv import load_dotenv # Make sure python-dotenv is installed
from uuid import uuid4 # Make sure uuid is imported
from apscheduler.schedulers.background import BackgroundScheduler

app = Flask(__name__)
CORS(app)
load_dotenv() # Load variables from .env file

# --- TWILIO CREDENTIALS ---
# Reads credentials from your .env file
ACCOUNT_SID = os.getenv("ACCOUNT_SID")
AUTH_TOKEN = os.getenv("AUTH_TOKEN")
# --- Use WhatsApp Sandbox Number for sending ---
# NOTE: Replace with your actual Sandbox number if different
TWILIO_WHATSAPP_SANDBOX_NUMBER = "whatsapp:+14155238886" # Default Sandbox number

client = Client(ACCOUNT_SID, AUTH_TOKEN) if all([ACCOUNT_SID, AUTH_TOKEN]) else None

# Check if credentials loaded
if not client:
    print("!!! ERROR: Twilio ACCOUNT_SID or AUTH_TOKEN not found in .env file.")

# --- LOAD ORDERS FROM JSON FILE ---
ORDERS_FILE = "medicine_orders.json"

def load_orders_from_file():
    """Load orders from medicine_orders.json file"""
    try:
        if os.path.exists(ORDERS_FILE):
            with open(ORDERS_FILE, 'r') as f:
                data = json.load(f)
                return data.get('users', {})
    except Exception as e:
        print(f"Error loading orders file: {e}")
    return {}

def get_order_details(order_number):
    """Search for order by order number across all users"""
    try:
        users = load_orders_from_file()
        for user_id, user_data in users.items():
            for order in user_data.get('orders', []):
                if order.get('orderNumber', '').upper() == order_number.upper():
                    return {
                        "orderNumber": order.get('orderNumber'),
                        "status": order.get('status'),
                        "patientName": order.get('patientName'),
                        "orderDate": order.get('orderDate'),
                        "deliveryDate": order.get('deliveryDate'),
                        "medicines": order.get('medicines', [])
                    }
    except Exception as e:
        print(f"Error getting order details: {e}")
    return None

# =====================================================================
# --- BACK-END API ROUTES ---
# =====================================================================

# --- Route for Incoming WhatsApp/SMS (Replies via TwiML) ---
@app.route("/whatsapp-order", methods=['POST'])
def whatsapp_order():
    """Handles incoming WhatsApp/SMS messages and replies using TwiML."""
    message_body = request.form.get('Body', '').strip()
    from_number_raw = request.form.get('From') # e.g., 'whatsapp:+919...' or '+919...'
    response = MessagingResponse()
    reply_message_text = ""

    print(f"Incoming message from: {from_number_raw}, Body: {message_body}") # Log incoming

    # Check if message is an order number (e.g., ORD-001, ORD-123)
    order_match = re.search(r'(ORD-\d+)', message_body, re.IGNORECASE)
    if order_match:
        order_number = order_match.group(1)
        details = get_order_details(order_number)
        if details:
            reply_message_text = f"✅ Your order placed successfully!\nOrder Number: {details['orderNumber']}\nStatus: {details['status']}"
        else:
            reply_message_text = f"Sorry, could not find order: {order_number}. Please check the order number and try again."
    
    elif message_body.lower().startswith("status"):
        match = re.search(r'status\s+(ORD-\d+)', message_body, re.IGNORECASE)
        if match:
            order_number = match.group(1)
            details = get_order_details(order_number)
            if details:
                medicines_list = ", ".join([m.get('name', 'Unknown') for m in details.get('medicines', [])])
                reply_message_text = (
                    f"📋 Order Status\n"
                    f"Order: {details['orderNumber']}\n"
                    f"Status: {details['status']}\n"
                    f"Patient: {details['patientName']}\n"
                    f"Delivery Date: {details['deliveryDate']}\n"
                    f"Medicines: {medicines_list if medicines_list else 'N/A'}"
                )
            else:
                reply_message_text = f"Sorry, could not find order: {order_number}."
        else:
            reply_message_text = "To check status, send 'status ORD-XXX' (e.g., status ORD-001)."

    else:
         # Default reply
         reply_message_text = "Welcome to Medicine Tracker!\nSend an order number (e.g., ORD-001) to confirm your order.\nOr send 'status ORD-XXX' to check order status."

    print(f"Replying to {from_number_raw} with: {reply_message_text}")
    response.message(reply_message_text)
    return str(response)


# --- Medicine Availability Check (Sends WhatsApp Notification) ---
def check_medicine_availability(medicine, location):
    print(f"Checking database for: {medicine} in {location}")
    if "paracetamol" in medicine.lower():
        return f"✅ Good news! We found {medicine} at 3 pharmacies near {location}."
    else:
        return f"❌ Sorry, {medicine} appears to be out of stock near {location}. We'll notify you."

@app.route("/check-availability", methods=['POST'])
def check_availability():
    """Handles availability check and sends WhatsApp notification."""
    if not client: return jsonify({"status": "error", "message": "Twilio client not configured."}), 500
    try:
        medicine = request.form.get('medicine')
        location = request.form.get('location')
        phone_number = request.form.get('phone') # User's E.164 phone number

        if not all([medicine, location, phone_number]):
            return jsonify({"status": "error", "message": "Missing form data."}), 400

        # Format number for WhatsApp
        whatsapp_to_number = f"whatsapp:{phone_number}"

        availability_message = check_medicine_availability(medicine, location)

        try:
            # Send WhatsApp message using Sandbox number
            message = client.messages.create(
                body=availability_message,
                from_=TWILIO_WHATSAPP_SANDBOX_NUMBER,
                to=whatsapp_to_number
            )
            print(f"Availability WhatsApp sent to {whatsapp_to_number}, SID: {message.sid}")
            return jsonify({"status": "success", "message": "WhatsApp notification sent."})
        except Exception as e:
            print(f"Twilio WhatsApp Error (Availability Check): {e}")
            # Check if it's an opt-in error (common with WhatsApp)
            if "permission" in str(e).lower():
                 return jsonify({"status": "error", "message": "Failed to send WhatsApp. User may need to message the Sandbox number first."}), 500
            return jsonify({"status": "error", "message": "Failed to send WhatsApp notification."}), 500

    except Exception as e:
        print(f"Server Error (Check Availability): {e}")
        return jsonify({"status": "error", "message": "Internal server error."}), 500

# --- Order Placement (Sends WhatsApp Confirmation) ---
@app.route("/place-order", methods=['POST'])
def place_order():
    """Handles order placement and sends WhatsApp confirmation."""
    if not client: return jsonify({"status": "error", "message": "Twilio client not configured."}), 500
    try:
        phone_number = request.form.get('phone') # User's E.164 phone number
        items = request.form.get('items', 'Item details not provided')
        address = f"{request.form.get('house', '')}, {request.form.get('place', '')}, {request.form.get('district', '')} - {request.form.get('pincode', '')}".strip(', ')
        order_date = request.form.get('order-date', 'Unknown Date')

        if not phone_number:
            return jsonify({"status": "error", "message": "Phone number is missing."}), 400

        # Format number for WhatsApp
        whatsapp_to_number = f"whatsapp:{phone_number}"

        print(f"Processing order submitted by phone: {phone_number}")

        order_id = uuid4().hex[:6].upper()
        print(f"Generated order ID: {order_id}")

        confirmation_message = (
            f"✅ Your order has been placed successfully!\n"
            f"Your Order ID is {order_id}.\n"
            f"Reply 'status {order_id}' anytime to check your order status."
        )

        try:
             # Send WhatsApp confirmation using Sandbox number
            message = client.messages.create(
                body=confirmation_message,
                from_=TWILIO_WHATSAPP_SANDBOX_NUMBER,
                to=whatsapp_to_number
            )
            print(f"Order confirmation WhatsApp sent to {whatsapp_to_number}, SID: {message.sid}")
            return jsonify({"status": "success", "message": "Order placed and WhatsApp sent."})
        except Exception as e:
            print(f"Twilio WhatsApp Error (Order Confirmation): {e}")
            if "permission" in str(e).lower():
                 return jsonify({"status": "success", "message": "Order placed but WhatsApp failed (User may need to message Sandbox first)."}), 200 # Still success for redirect
            return jsonify({"status": "success", "message": "Order placed but confirmation WhatsApp failed."}), 200 # Still success for redirect

    except Exception as e:
        print(f"Server Error (Place Order): {e}")
        return jsonify({"status": "error", "message": "Internal server error."}), 500

# =====================================================================
# --- FRONT-END WEBSITE ROUTES (No changes) ---
# =====================================================================
@app.route('/')
def serve_index():
    print("Serving app.html (main page)")
    return send_from_directory('.', 'app.html')

@app.route('/<path:filename>')
def serve_static(filename):
    print(f"Serving file: {filename}")
    return send_from_directory('.', filename)

# =====================================================================
# --- SCHEDULED MESSAGES ---
# =====================================================================

scheduler = BackgroundScheduler()

def send_scheduled_whatsapp(order_number, phone_number, message_text):
    """Send scheduled WhatsApp message"""
    if not client:
        print("Twilio client not configured")
        return False
    try:
        whatsapp_number = f"whatsapp:{phone_number}"
        message = client.messages.create(
            body=message_text,
            from_=TWILIO_WHATSAPP_SANDBOX_NUMBER,
            to=whatsapp_number
        )
        print(f"✅ Scheduled message sent to {phone_number} for order {order_number}")
        print(f"Message SID: {message.sid}")
        return True
    except Exception as e:
        print(f"❌ Error sending scheduled message: {e}")
        return False

@app.route("/schedule-message", methods=['POST'])
def schedule_message():
    """Schedule a WhatsApp message for a specific date and time"""
    if not client:
        return jsonify({"status": "error", "message": "Twilio client not configured"}), 500
    
    try:
        order_number = request.form.get('order_number')
        phone_number = request.form.get('phone_number')
        send_date = request.form.get('send_date')  # Format: YYYY-MM-DD
        send_time = request.form.get('send_time')  # Format: HH:MM (24-hour)
        message_text = request.form.get('message', '✅ Your order placed successfully!')
        
        if not all([order_number, phone_number, send_date, send_time]):
            return jsonify({"status": "error", "message": "Missing required fields"}), 400
        
        # Parse datetime
        datetime_str = f"{send_date} {send_time}"
        scheduled_datetime = datetime.strptime(datetime_str, "%Y-%m-%d %H:%M")
        
        # Create unique job ID
        job_id = f"order_{order_number}_{send_date}_{send_time}"
        
        # Add job to scheduler
        scheduler.add_job(
            send_scheduled_whatsapp,
            'date',
            run_date=scheduled_datetime,
            args=[order_number, phone_number, message_text],
            id=job_id,
            replace_existing=True
        )
        
        print(f"✅ Message scheduled for {order_number}")
        print(f"   Date: {send_date}, Time: {send_time}")
        print(f"   Phone: {phone_number}")
        
        return jsonify({
            "status": "success",
            "message": f"Message scheduled for {send_date} at {send_time}",
            "job_id": job_id
        })
    
    except ValueError as e:
        return jsonify({"status": "error", "message": f"Invalid date/time format: {e}"}), 400
    except Exception as e:
        print(f"Error scheduling message: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500

# =====================================================================
# --- Run the Application ---
# =====================================================================
if __name__ == "__main__":
    # Start the scheduler
    if not scheduler.running:
        scheduler.start()
        print("✅ Message scheduler started")

    print("Starting Flask server...")
    print(f"Your website is available at: http://127.0.0.1:8000")
    print(f"Scheduled messages endpoint: POST /schedule-message")
    app.run(host='127.0.0.1', port=8000)