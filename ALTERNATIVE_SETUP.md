# Alternative Setup - Windows Defender Blocking ngrok

Windows Defender is blocking ngrok. Use one of these alternatives:

## ✅ OPTION 1: Cloudflare Tunnel (Easiest)

### Step 1: Install Cloudflare Tunnel
```powershell
pip install cloudflared
```

### Step 2: Start Your Flask App
```powershell
cd "C:\Users\vidya\Documents\medicine tracker"
python app.py
```

### Step 3: In NEW PowerShell Window, Start Tunnel
```powershell
cloudflared tunnel --url http://localhost:8000
```

You'll see:
```
Your quick tunnel has been created! Visit it at (it may take some time to be reachable):
https://abc123def456.trycloudflare.com
```

### Step 4: Configure Twilio
1. Go to: https://console.twilio.com/
2. Messaging > Try it out > Send a WhatsApp message
3. Find "When a message comes in"
4. Paste: `https://abc123def456.trycloudflare.com/whatsapp-order`
5. Click Save

### Step 5: Test
Send WhatsApp to +1 415-523-8886: `ORD-001`
You should get reply!

---

## ✅ OPTION 2: Localtunnel

### Step 1: Install Localtunnel
```powershell
npm install -g localtunnel
```

### Step 2: Start Your Flask App
```powershell
cd "C:\Users\vidya\Documents\medicine tracker"
python app.py
```

### Step 3: In NEW PowerShell Window, Start Tunnel
```powershell
lt --port 8000
```

You'll see:
```
your url is: https://abc123def456.loca.lt
```

### Step 4: Configure Twilio
1. Go to: https://console.twilio.com/
2. Messaging > Try it out > Send a WhatsApp message
3. Find "When a message comes in"
4. Paste: `https://abc123def456.loca.lt/whatsapp-order`
5. Click Save

### Step 5: Test
Send WhatsApp to +1 415-523-8886: `ORD-001`
You should get reply!

---

## ✅ OPTION 3: Expose via Your Router (Advanced)

If you have a public IP and can port forward:
1. Port forward 8000 to your machine
2. Get your public IP
3. Use: `http://your-public-ip:8000/whatsapp-order`

---

## 🎯 Recommended: Use Cloudflare Tunnel

It's the easiest and most reliable. Just follow OPTION 1 above.

**Both windows must stay open:**
- Window 1: Flask app (`python app.py`)
- Window 2: Tunnel (`cloudflared tunnel --url http://localhost:8000`)
