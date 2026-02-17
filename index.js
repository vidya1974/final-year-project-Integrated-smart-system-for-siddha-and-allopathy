
// Start the Express server (moved to end of file)

const express = require('express');
const bodyParser = require('body-parser');
const { MessagingResponse } = require('twilio').twiml;
const fs = require('fs');
const path = require('path');

// JSON Helper Functions for robust file handling
class JSONFileManager {
  constructor() {
    this.backupDir = path.join(__dirname, 'backups');
    this.ensureBackupDir();
  }

  ensureBackupDir() {
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
    }
  }

  // Safe JSON read with backup and recovery
  safeReadJSON(filePath, defaultData = null) {
    try {
      if (!fs.existsSync(filePath)) {
        console.log(`📄 File ${filePath} does not exist, using default data`);
        return defaultData || {};
      }

      const content = fs.readFileSync(filePath, 'utf8');
      
      // Check if file is empty
      if (!content.trim()) {
        console.log(`⚠️ File ${filePath} is empty, using default data`);
        return defaultData || {};
      }

      const data = JSON.parse(content);
      console.log(`✅ Successfully read JSON from ${filePath}`);
      return data;
      
    } catch (error) {
      console.error(`❌ Error reading JSON from ${filePath}:`, error.message);
      
      // Try to recover from backup
      const backupPath = this.getBackupPath(filePath);
      if (fs.existsSync(backupPath)) {
        console.log(`🔄 Attempting to recover from backup: ${backupPath}`);
        try {
          const backupContent = fs.readFileSync(backupPath, 'utf8');
          const backupData = JSON.parse(backupContent);
          console.log(`✅ Successfully recovered from backup`);
          
          // Restore the corrupted file with backup data
          this.safeWriteJSON(filePath, backupData);
          return backupData;
        } catch (backupError) {
          console.error(`❌ Backup file is also corrupted:`, backupError.message);
        }
      }
      
      // If all else fails, return default data and create a new file
      console.log(`🆕 Creating new file with default data`);
      const newData = defaultData || {};
      this.safeWriteJSON(filePath, newData);
      return newData;
    }
  }

  // Safe JSON write with backup
  safeWriteJSON(filePath, data) {
    try {
      // Create backup before writing
      if (fs.existsSync(filePath)) {
        this.createBackup(filePath);
      }

      // Ensure directory exists
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      // Write with proper formatting
      const jsonString = JSON.stringify(data, null, 2);
      fs.writeFileSync(filePath, jsonString, 'utf8');
      
      console.log(`✅ Successfully wrote JSON to ${filePath}`);
      return true;
      
    } catch (error) {
      console.error(`❌ Error writing JSON to ${filePath}:`, error.message);
      return false;
    }
  }

  // Create backup of existing file
  createBackup(filePath) {
    try {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const fileName = path.basename(filePath, '.json');
      const backupPath = path.join(this.backupDir, `${fileName}_backup_${timestamp}.json`);
      
      fs.copyFileSync(filePath, backupPath);
      console.log(`💾 Backup created: ${backupPath}`);
      
      // Keep only last 5 backups
      this.cleanOldBackups(fileName);
      
    } catch (error) {
      console.error(`❌ Error creating backup:`, error.message);
    }
  }

  // Clean old backups (keep only last 5)
  cleanOldBackups(fileName) {
    try {
      const files = fs.readdirSync(this.backupDir)
        .filter(file => file.startsWith(`${fileName}_backup_`))
        .map(file => ({
          name: file,
          path: path.join(this.backupDir, file),
          time: fs.statSync(path.join(this.backupDir, file)).mtime
        }))
        .sort((a, b) => b.time - a.time);

      // Remove files beyond the 5th one
      files.slice(5).forEach(file => {
        fs.unlinkSync(file.path);
        console.log(`🗑️ Removed old backup: ${file.name}`);
      });
    } catch (error) {
      console.error(`❌ Error cleaning old backups:`, error.message);
    }
  }

  // Get backup path for a file
  getBackupPath(filePath) {
    const fileName = path.basename(filePath, '.json');
    const files = fs.readdirSync(this.backupDir)
      .filter(file => file.startsWith(`${fileName}_backup_`))
      .map(file => ({
        name: file,
        path: path.join(this.backupDir, file),
        time: fs.statSync(path.join(this.backupDir, file)).mtime
      }))
      .sort((a, b) => b.time - a.time);

    return files.length > 0 ? files[0].path : null;
  }

  // Validate JSON structure
  validateJSONStructure(data, expectedStructure) {
    if (!expectedStructure) return true;
    
    for (const key in expectedStructure) {
      if (!(key in data)) {
        console.warn(`⚠️ Missing required field: ${key}`);
        return false;
      }
    }
    return true;
  }
  // Validate JSON structure
  validateJSONStructure(data, expectedStructure) {
    if (!expectedStructure) {
      return true; // If no structure specified, consider valid
    }
    for (const key in expectedStructure) {
      if (!(key in data)) {
        return false;
      }
    }
    return true;
  }
}

// Initialize JSON file manager
const jsonManager = new JSONFileManager();

const app = express();
app.use(bodyParser.urlencoded({ extended: false }));
app.use(bodyParser.json());
app.use(express.static('.')); // Serve static files

// Root route - serve app.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'app.html'));
});

// Login data storage endpoint
app.post('/api/login', (req, res) => {
  try {
    const { username, email, phone, age } = req.body;
    
    // Read existing login data using safe JSON manager
    const loginDataPath = path.join(__dirname, 'login_data.json');
    const defaultLoginData = { users: [], nextId: 1 };
    const loginData = jsonManager.safeReadJSON(loginDataPath, defaultLoginData);
    
    // Validate structure
    if (!jsonManager.validateJSONStructure(loginData, { users: [], nextId: 1 })) {
      console.warn('⚠️ Login data structure invalid, using defaults');
      loginData.users = loginData.users || [];
      loginData.nextId = loginData.nextId || 1;
    }
    
    // Check if user already exists (by email or username)
    let existingUser = null;
    let isNewUser = false;
    
    // First check by email (most reliable)
    existingUser = loginData.users.find(user => 
      user.email.toLowerCase() === email.toLowerCase()
    );
    
    let userToReturn;
    
    if (existingUser) {
      // User exists - update their login time and return existing ID
      existingUser.loginTime = new Date().toISOString();
      existingUser.timestamp = Date.now();
      // Update other fields in case they changed
      existingUser.username = username;
      existingUser.phone = phone;
      existingUser.age = parseInt(age);
      
      userToReturn = existingUser;
      isNewUser = false;
      
      console.log(`🔄 Existing user login: ${username} (ID: ${existingUser.id})`);
    } else {
      // New user - create new entry
      const newUser = {
        id: loginData.nextId,
        username: username,
        email: email,
        phone: phone,
        age: parseInt(age),
        loginTime: new Date().toISOString(),
        timestamp: Date.now()
      };
      
      // Add user to array and increment ID
      loginData.users.push(newUser);
      loginData.nextId += 1;
      
      userToReturn = newUser;
      isNewUser = true;
      
      console.log(`✨ New user created: ${username} (ID: ${newUser.id})`);
    }
    
    // Save updated data to file using safe JSON manager
    const writeSuccess = jsonManager.safeWriteJSON(loginDataPath, loginData);
    if (!writeSuccess) {
      throw new Error('Failed to save login data');
    }
    
    // Return success response
    res.json({
      success: true,
      message: isNewUser ? 'New user created successfully' : 'Existing user logged in successfully',
      userId: userToReturn.id,
      user: userToReturn,
      isNewUser: isNewUser
    });
    
  } catch (error) {
    console.error('Error storing login data:', error);
    res.status(500).json({
      success: false,
      message: 'Error storing login data',
      error: error.message
    });
  }
});

// Get all login data endpoint
app.get('/api/login-data', (req, res) => {
  try {
    const loginDataPath = path.join(__dirname, 'login_data.json');
    const defaultLoginData = { users: [], nextId: 1 };
    const loginData = jsonManager.safeReadJSON(loginDataPath, defaultLoginData);
    
    // Validate and fix structure if needed
      if (!loginData.users) {
        loginData.users = [];
      }
      if (!loginData.nextId) {
        loginData.nextId = 1;
      }
    
      res.json(loginData);
  } catch (error) {
    console.error('Error reading login data:', error);
    res.status(500).json({ 
      error: 'Error reading login data',
      message: 'JSON file may be corrupted. Please check server logs.',
      fallback: { users: [], nextId: 1 }
    });
  }
});
// Robust endpoint to get all medicines
app.get('/api/medicines', (req, res) => {
  try {
    const availabilityPath = path.join(__dirname, 'medicine_availability.json');
    const defaultData = { cities: [], medicines: [] };
    const data = jsonManager.safeReadJSON(availabilityPath, defaultData);
    // Ensure medicines array exists
    const medicines = data.medicines || [];
    res.json(medicines);
  } catch (error) {
    console.error('Error reading medicines data:', error);
    res.status(500).json({ 
      error: 'Error reading medicines data',
      message: 'Medicine availability file may be corrupted. Please check server logs.',
      fallback: []
    });
  }
});

// Get user statistics endpoint
app.get('/api/user-stats', (req, res) => {
  try {
    const loginDataPath = path.join(__dirname, 'login_data.json');
    const defaultLoginData = { users: [], nextId: 1 };
    const loginData = jsonManager.safeReadJSON(loginDataPath, defaultLoginData);
    
    // Ensure users array exists
    const users = loginData.users || [];
    const stats = {
      totalUsers: users.length,
      nextId: loginData.nextId || 1
    };
    res.json(stats);
  } catch (error) {
    console.error('Error getting user stats:', error);
    res.status(500).json({
      success: false,
      message: 'Error getting user stats',
      error: error.message
    });
  }
});

// Get all cities endpoint
app.get('/api/cities', (req, res) => {
  try {
    const availabilityPath = path.join(__dirname, 'medicine_availability.json');
    const defaultData = { cities: [], medicines: [] };
    const data = jsonManager.safeReadJSON(availabilityPath, defaultData);
    
    // Ensure cities array exists
    const cities = data.cities || [];
    res.json(cities);
  } catch (error) {
    console.error('Error reading cities data:', error);
    res.status(500).json({ 
      error: 'Error reading cities data',
      message: 'Medicine availability file may be corrupted. Please check server logs.',
      fallback: []
    });
  }
});

// Check medicine availability endpoint
app.post('/api/check-availability', (req, res) => {
  try {
    const { medicine, location } = req.body;
    
    // Read medicine availability data using safe JSON manager
    const availabilityPath = path.join(__dirname, 'medicine_availability.json');
    const defaultData = { cities: [], medicines: [] };
    const availabilityData = jsonManager.safeReadJSON(availabilityPath, defaultData);
    
    // Ensure cities array exists
    const cities = availabilityData.cities || [];
    
    // Find city by name (case insensitive)
    const city = cities.find(c => 
      c.name && c.name.toLowerCase().includes(location.toLowerCase()) ||
      location.toLowerCase().includes(c.name.toLowerCase())
    );
    
    if (!city) {
      res.json({
        available: false,
        message: `Location "${location}" not found in our database`,
        city: null,
        medicine: medicine
      });
      return;
    }
    
    // Check if medicine is available
    const isAvailable = city.medicine_available;
    
    res.json({
      available: isAvailable,
      message: isAvailable ? 
        `Medicine "${medicine}" is available in ${city.name}` : 
        `Medicine "${medicine}" is not available in ${city.name}`,
      city: city,
      medicine: medicine,
      delivery_time: city.delivery_time,
      pharmacy_count: city.pharmacy_count,
      reason: city.reason || null
    });
    
  } catch (error) {
    console.error('Error checking medicine availability:', error);
    res.status(500).json({
      success: false,
      message: 'Error checking availability',
      error: error.message
    });
  }
});

// Get available medicines endpoint
app.get('/api/medicines', (req, res) => {
  try {
    const availabilityPath = path.join(__dirname, 'medicine_availability.json');
    const defaultData = { cities: [], medicines: [] };
    const data = jsonManager.safeReadJSON(availabilityPath, defaultData);
    
    // Ensure medicines array exists
    const medicines = data.medicines || [];
    res.json(medicines);
  } catch (error) {
    console.error('Error reading medicines data:', error);
    res.status(500).json({ 
      error: 'Error reading medicines data',
      message: 'Medicine availability file may be corrupted. Please check server logs.',
      fallback: []
    });
  }
});

// JSON File Recovery and Health Check endpoint
app.get('/api/json-health', (req, res) => {
  try {
    const healthReport = {
      timestamp: new Date().toISOString(),
      files: {},
      overall: 'healthy'
    };

    // Check login_data.json
    const loginDataPath = path.join(__dirname, 'login_data.json');
    try {
      const loginData = jsonManager.safeReadJSON(loginDataPath, { users: [], nextId: 1 });
      healthReport.files.login_data = {
        status: 'healthy',
        users: loginData.users ? loginData.users.length : 0,
        nextId: loginData.nextId || 1
      };
    } catch (error) {
      healthReport.files.login_data = {
        status: 'corrupted',
        error: error.message
      };
      healthReport.overall = 'degraded';
    }

    // Check medicine_availability.json
    const availabilityPath = path.join(__dirname, 'medicine_availability.json');
    try {
      const availabilityData = jsonManager.safeReadJSON(availabilityPath, { cities: [], medicines: [] });
      healthReport.files.medicine_availability = {
        status: 'healthy',
        cities: availabilityData.cities ? availabilityData.cities.length : 0,
        medicines: availabilityData.medicines ? availabilityData.medicines.length : 0
      };
    } catch (error) {
      healthReport.files.medicine_availability = {
        status: 'corrupted',
        error: error.message
      };
      healthReport.overall = 'degraded';
    }

    // Check medicine_schedules.json
    const schedulesPath = path.join(__dirname, 'medicine_schedules.json');
    try {
      const schedulesData = jsonManager.safeReadJSON(schedulesPath, { users: {}, globalNextId: 1, frequencyOptions: [], commonMedicines: [] });
      healthReport.files.medicine_schedules = {
        status: 'healthy',
        users: schedulesData.users ? Object.keys(schedulesData.users).length : 0,
        globalNextId: schedulesData.globalNextId || 1
      };
    } catch (error) {
      healthReport.files.medicine_schedules = {
        status: 'corrupted',
        error: error.message
      };
      healthReport.overall = 'degraded';
    }

    // Check medicine_orders.json
    const ordersPath = path.join(__dirname, 'medicine_orders.json');
    try {
      const ordersData = jsonManager.safeReadJSON(ordersPath, { users: {}, globalNextOrderNumber: 1, orderStatuses: [], paymentStatuses: [], deliveryTimeSlots: [] });
      healthReport.files.medicine_orders = {
        status: 'healthy',
        users: ordersData.users ? Object.keys(ordersData.users).length : 0,
        globalNextOrderNumber: ordersData.globalNextOrderNumber || 1
      };
    } catch (error) {
      healthReport.files.medicine_orders = {
        status: 'corrupted',
        error: error.message
      };
      healthReport.overall = 'degraded';
    }

    // Check medicine_kits.json
    const kitsPath = path.join(__dirname, 'medicine_kits.json');
    try {
      const kitsData = jsonManager.safeReadJSON(kitsPath, { users: {}, globalNextId: 1, kitTypes: [], kitStatuses: [] });
      healthReport.files.medicine_kits = {
        status: 'healthy',
        users: kitsData.users ? Object.keys(kitsData.users).length : 0,
        globalNextId: kitsData.globalNextId || 1
      };
    } catch (error) {
      healthReport.files.medicine_kits = {
        status: 'corrupted',
        error: error.message
      };
      healthReport.overall = 'degraded';
    }

    // Check user_profiles directory
    const profilesDir = path.join(__dirname, 'user_profiles');
    try {
      if (fs.existsSync(profilesDir)) {
        const profileFiles = fs.readdirSync(profilesDir).filter(file => file.endsWith('.json'));
        healthReport.files.user_profiles = {
          status: 'healthy',
          count: profileFiles.length
        };
    } else {
        healthReport.files.user_profiles = {
          status: 'healthy',
          count: 0,
          note: 'Directory does not exist yet'
        };
    }
  } catch (error) {
      healthReport.files.user_profiles = {
        status: 'error',
        error: error.message
      };
    }

    // Check backups directory
    try {
      if (fs.existsSync(jsonManager.backupDir)) {
        const backupFiles = fs.readdirSync(jsonManager.backupDir);
        healthReport.files.backups = {
          status: 'healthy',
          count: backupFiles.length
        };
    } else {
        healthReport.files.backups = {
          status: 'healthy',
          count: 0,
          note: 'Backup directory does not exist yet'
        };
    }
  } catch (error) {
      healthReport.files.backups = {
        status: 'error',
        error: error.message
      };
    }

    res.json(healthReport);
  } catch (error) {
    console.error('Error generating health report:', error);
    res.status(500).json({
      error: 'Error generating health report',
      message: error.message,
      timestamp: new Date().toISOString()
    });
  }
});

// Force JSON file recovery endpoint
app.post('/api/recover-json', (req, res) => {
  try {
    const { fileType } = req.body;
    let filePath, defaultData, result;

    switch (fileType) {
      case 'login_data':
        filePath = path.join(__dirname, 'login_data.json');
        defaultData = { users: [], nextId: 1 };
        break;
      case 'medicine_availability':
        filePath = path.join(__dirname, 'medicine_availability.json');
        defaultData = { cities: [], medicines: [] };
        break;
      case 'medicine_schedules':
        filePath = path.join(__dirname, 'medicine_schedules.json');
        defaultData = { schedules: [], nextId: 1, frequencyOptions: [], commonMedicines: [] };
        break;
      default:
        return res.status(400).json({ error: 'Invalid file type' });
    }

    // Force recovery by reading with safe method
    result = jsonManager.safeReadJSON(filePath, defaultData);
    
    // Write back to ensure file is valid
    const writeSuccess = jsonManager.safeWriteJSON(filePath, result);
    
    res.json({
      success: true,
      message: `${fileType} file recovered successfully`,
      fileType: fileType,
      data: result,
      writeSuccess: writeSuccess
    });

  } catch (error) {
    console.error('Error recovering JSON file:', error);
    res.status(500).json({
      success: false,
      error: 'Error recovering JSON file',
      message: error.message
    });
  }
});

// Medicine Schedules API Endpoints

// Get all medicine schedules
app.get('/api/medicine-schedules', (req, res) => {
  try {
    const schedulesPath = path.join(__dirname, 'medicine_schedules.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      frequencyOptions: ['Daily', 'Twice Daily', 'Three Times Daily', 'Weekly', 'Monthly', 'As Needed'],
      commonMedicines: ['Paracetamol', 'Amoxicillin', 'Metformin', 'Aspirin', 'Ibuprofen', 'Omeprazole', 'Atorvastatin', 'Lisinopril']
    };
    const data = jsonManager.safeReadJSON(schedulesPath, defaultData);
    
    // Get current user ID from query parameter or default to 1
    const userId = req.query.userId || '1';
    
    // Get user's schedules or return empty array
    const userSchedules = data.users[userId] ? data.users[userId].schedules : [];
    
    res.json({
      schedules: userSchedules,
      frequencyOptions: data.frequencyOptions,
      commonMedicines: data.commonMedicines,
      userId: userId,
      nextId: data.users[userId] ? data.users[userId].nextScheduleId : 1
    });
  } catch (error) {
    console.error('Error reading medicine schedules:', error);
    res.status(500).json({ 
      error: 'Error reading medicine schedules',
      message: 'Schedules file may be corrupted. Please check server logs.',
      fallback: { schedules: [], nextId: 1, frequencyOptions: [], commonMedicines: [] }
    });
  }
});

// Add new medicine schedule
app.post('/api/medicine-schedules', (req, res) => {
  try {
    const { patientName, medicine, deliveryDate, frequency, duration, notes, userId } = req.body;
    
    const schedulesPath = path.join(__dirname, 'medicine_schedules.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      frequencyOptions: ['Daily', 'Twice Daily', 'Three Times Daily', 'Weekly', 'Monthly', 'As Needed'],
      commonMedicines: ['Paracetamol', 'Amoxicillin', 'Metformin', 'Aspirin', 'Ibuprofen', 'Omeprazole', 'Atorvastatin', 'Lisinopril']
    };
    const data = jsonManager.safeReadJSON(schedulesPath, defaultData);
    
    // Get user ID from request or default to 1
    const currentUserId = userId || '1';
    
    // Ensure users object exists
    data.users = data.users || {};
    data.globalNextId = data.globalNextId || 1;
    
    // Initialize user if doesn't exist
    if (!data.users[currentUserId]) {
      data.users[currentUserId] = {
        userId: currentUserId,
        username: patientName || `User ${currentUserId}`,
        schedules: [],
        nextScheduleId: 1
      };
    }
    
    // Ensure user has schedules array
    data.users[currentUserId].schedules = data.users[currentUserId].schedules || [];
    data.users[currentUserId].nextScheduleId = data.users[currentUserId].nextScheduleId || 1;
    
    // Create new schedule
    const newSchedule = {
      id: data.users[currentUserId].nextScheduleId,
      patientName: patientName || "",
      medicine: medicine || "",
      deliveryDate: deliveryDate || "",
      frequency: frequency || "",
      duration: parseInt(duration) || 0,
      createdAt: new Date().toISOString(),
      status: "active",
      notes: notes || ""
    };
    
    // Add to user's schedules array
    data.users[currentUserId].schedules.push(newSchedule);
    data.users[currentUserId].nextScheduleId += 1;
    data.globalNextId += 1;
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(schedulesPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save schedule data');
    }
    
    console.log(`📅 New medicine schedule created for user ${currentUserId}: ${patientName} - ${medicine}`);
    
    res.json({
      success: true,
      message: 'Medicine schedule saved successfully',
      schedule: newSchedule,
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error saving medicine schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Error saving medicine schedule',
      error: error.message
    });
  }
});

// Update medicine schedule
app.put('/api/medicine-schedules/:id', (req, res) => {
  try {
    const scheduleId = parseInt(req.params.id);
    const { patientName, medicine, deliveryDate, frequency, duration, notes, status, userId } = req.body;
    
    const schedulesPath = path.join(__dirname, 'medicine_schedules.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      frequencyOptions: ['Daily', 'Twice Daily', 'Three Times Daily', 'Weekly', 'Monthly', 'As Needed'],
      commonMedicines: ['Paracetamol', 'Amoxicillin', 'Metformin', 'Aspirin', 'Ibuprofen', 'Omeprazole', 'Atorvastatin', 'Lisinopril']
    };
    const data = jsonManager.safeReadJSON(schedulesPath, defaultData);
    
    // Get user ID from request or default to 1
    const currentUserId = userId || '1';
    
    // Check if user exists
    if (!data.users[currentUserId]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Find and update schedule in user's schedules
    const scheduleIndex = data.users[currentUserId].schedules.findIndex(s => s.id === scheduleId);
    
    if (scheduleIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Schedule not found for this user'
      });
    }
    
    // Update schedule
    data.users[currentUserId].schedules[scheduleIndex] = {
      ...data.users[currentUserId].schedules[scheduleIndex],
      patientName: patientName || data.users[currentUserId].schedules[scheduleIndex].patientName,
      medicine: medicine || data.users[currentUserId].schedules[scheduleIndex].medicine,
      deliveryDate: deliveryDate || data.users[currentUserId].schedules[scheduleIndex].deliveryDate,
      frequency: frequency || data.users[currentUserId].schedules[scheduleIndex].frequency,
      duration: duration ? parseInt(duration) : data.users[currentUserId].schedules[scheduleIndex].duration,
      notes: notes !== undefined ? notes : data.users[currentUserId].schedules[scheduleIndex].notes,
      status: status || data.users[currentUserId].schedules[scheduleIndex].status,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(schedulesPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save schedule data');
    }
    
    console.log(`📅 Medicine schedule updated for user ${currentUserId}: ID ${scheduleId}`);
    
    res.json({
      success: true,
      message: 'Medicine schedule updated successfully',
      schedule: data.users[currentUserId].schedules[scheduleIndex],
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error updating medicine schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating medicine schedule',
      error: error.message
    });
  }
});

// Delete medicine schedule
app.delete('/api/medicine-schedules/:id', (req, res) => {
  try {
    const scheduleId = parseInt(req.params.id);
    const { userId } = req.query;
    
    const schedulesPath = path.join(__dirname, 'medicine_schedules.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      frequencyOptions: ['Daily', 'Twice Daily', 'Three Times Daily', 'Weekly', 'Monthly', 'As Needed'],
      commonMedicines: ['Paracetamol', 'Amoxicillin', 'Metformin', 'Aspirin', 'Ibuprofen', 'Omeprazole', 'Atorvastatin', 'Lisinopril']
    };
    const data = jsonManager.safeReadJSON(schedulesPath, defaultData);
    
    // Get user ID from query or default to 1
    const currentUserId = userId || '1';
    
    // Check if user exists
    if (!data.users[currentUserId]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Find and remove schedule from user's schedules
    const scheduleIndex = data.users[currentUserId].schedules.findIndex(s => s.id === scheduleId);
    
    if (scheduleIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Schedule not found for this user'
      });
    }
    
    const deletedSchedule = data.users[currentUserId].schedules[scheduleIndex];
    data.users[currentUserId].schedules.splice(scheduleIndex, 1);
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(schedulesPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save schedule data');
    }
    
    console.log(`🗑️ Medicine schedule deleted for user ${currentUserId}: ID ${scheduleId}`);
    
    res.json({
      success: true,
      message: 'Medicine schedule deleted successfully',
      deletedSchedule: deletedSchedule,
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error deleting medicine schedule:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting medicine schedule',
      error: error.message
    });
  }
});

// Medicine Orders API Endpoints

// Get all orders for a user
app.get('/api/medicine-orders', (req, res) => {
  try {
    const ordersPath = path.join(__dirname, 'medicine_orders.json');
    const defaultData = { 
      users: {},
      globalNextOrderNumber: 1,
      orderStatuses: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
      paymentStatuses: ['pending', 'paid', 'failed', 'refunded'],
      deliveryTimeSlots: ['Morning (9 AM - 12 PM)', 'Afternoon (12 PM - 5 PM)', 'Evening (5 PM - 8 PM)', 'Any Time']
    };
    const data = jsonManager.safeReadJSON(ordersPath, defaultData);
    
    // Get current user ID from query parameter or default to 1
    const userId = req.query.userId || '1';
    
    // Get user's orders or return empty array
    const userOrders = data.users[userId] ? data.users[userId].orders : [];
    
    res.json({
      orders: userOrders,
      orderStatuses: data.orderStatuses,
      paymentStatuses: data.paymentStatuses,
      deliveryTimeSlots: data.deliveryTimeSlots,
      userId: userId,
      nextOrderId: data.users[userId] ? data.users[userId].nextOrderId : 1
    });
  } catch (error) {
    console.error('Error reading medicine orders:', error);
    res.status(500).json({ 
      error: 'Error reading medicine orders',
      message: 'Orders file may be corrupted. Please check server logs.',
      fallback: { orders: [], nextOrderId: 1, orderStatuses: [], paymentStatuses: [], deliveryTimeSlots: [] }
    });
  }
});

// Add new medicine order
app.post('/api/medicine-orders', (req, res) => {
  try {
    const { 
      patientName, 
      medicines, 
      orderDate, 
      deliveryDate, 
      deliveryAddress, 
      phoneNumber, 
      notes, 
      userId 
    } = req.body;
    
    const ordersPath = path.join(__dirname, 'medicine_orders.json');
    const defaultData = { 
      users: {},
      globalNextOrderNumber: 1,
      orderStatuses: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
      paymentStatuses: ['pending', 'paid', 'failed', 'refunded'],
      deliveryTimeSlots: ['Morning (9 AM - 12 PM)', 'Afternoon (12 PM - 5 PM)', 'Evening (5 PM - 8 PM)', 'Any Time']
    };
    const data = jsonManager.safeReadJSON(ordersPath, defaultData);
    
    // Get user ID from request or default to 1
    const currentUserId = userId || '1';
    
    // Ensure users object exists
    data.users = data.users || {};
    data.globalNextOrderNumber = data.globalNextOrderNumber || 1;
    
    // Initialize user if doesn't exist
    if (!data.users[currentUserId]) {
      data.users[currentUserId] = {
        userId: currentUserId,
        username: patientName || `User ${currentUserId}`,
        orders: [],
        nextOrderId: 1
      };
    }
    
    // Ensure user has orders array
    data.users[currentUserId].orders = data.users[currentUserId].orders || [];
    data.users[currentUserId].nextOrderId = data.users[currentUserId].nextOrderId || 1;
    
    // Generate order number
    const orderNumber = `ORD-${String(data.globalNextOrderNumber).padStart(3, '0')}`;
    
    // Create new order
    const newOrder = {
      id: data.users[currentUserId].nextOrderId,
      orderNumber: orderNumber,
      patientName: patientName || "",
      medicines: medicines || [],
      orderDate: orderDate || new Date().toISOString().split('T')[0],
      deliveryDate: deliveryDate || "",
      status: "pending",
      paymentStatus: "pending",
      deliveryAddress: deliveryAddress || "",
      phoneNumber: phoneNumber || "",
      notes: notes || "",
      createdAt: new Date().toISOString()
    };
    
    // Add to user's orders array
    data.users[currentUserId].orders.push(newOrder);
    data.users[currentUserId].nextOrderId += 1;
    data.globalNextOrderNumber += 1;
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(ordersPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save order data');
    }
    
    console.log(`📦 New medicine order created for user ${currentUserId}: ${orderNumber}`);
    
    res.json({
      success: true,
      message: 'Medicine order created successfully',
      order: newOrder,
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error creating medicine order:', error);
    res.status(500).json({
      success: false,
      message: 'Error creating medicine order',
      error: error.message
    });
  }
});

// Update medicine order
app.put('/api/medicine-orders/:id', (req, res) => {
  try {
    const orderId = parseInt(req.params.id);
    const { 
      status, 
      paymentStatus, 
      deliveryDate, 
      notes, 
      userId 
    } = req.body;
    
    const ordersPath = path.join(__dirname, 'medicine_orders.json');
    const defaultData = { 
      users: {},
      globalNextOrderNumber: 1,
      orderStatuses: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
      paymentStatuses: ['pending', 'paid', 'failed', 'refunded'],
      deliveryTimeSlots: ['Morning (9 AM - 12 PM)', 'Afternoon (12 PM - 5 PM)', 'Evening (5 PM - 8 PM)', 'Any Time']
    };
    const data = jsonManager.safeReadJSON(ordersPath, defaultData);
    
    // Get user ID from request or default to 1
    const currentUserId = userId || '1';
    
    // Check if user exists
    if (!data.users[currentUserId]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Find and update order in user's orders
    const orderIndex = data.users[currentUserId].orders.findIndex(o => o.id === orderId);
    
    if (orderIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Order not found for this user'
      });
    }
    
    // Update order
    data.users[currentUserId].orders[orderIndex] = {
      ...data.users[currentUserId].orders[orderIndex],
      status: status || data.users[currentUserId].orders[orderIndex].status,
      paymentStatus: paymentStatus || data.users[currentUserId].orders[orderIndex].paymentStatus,
      deliveryDate: deliveryDate || data.users[currentUserId].orders[orderIndex].deliveryDate,
      notes: notes !== undefined ? notes : data.users[currentUserId].orders[orderIndex].notes,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(ordersPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save order data');
    }
    
    console.log(`📦 Medicine order updated for user ${currentUserId}: Order ID ${orderId}`);
    
    res.json({
      success: true,
      message: 'Medicine order updated successfully',
      order: data.users[currentUserId].orders[orderIndex],
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error updating medicine order:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating medicine order',
      error: error.message
    });
  }
});

// Delete medicine order
app.delete('/api/medicine-orders/:id', (req, res) => {
  try {
    const orderId = parseInt(req.params.id);
    const { userId } = req.query;
    
    const ordersPath = path.join(__dirname, 'medicine_orders.json');
    const defaultData = { 
      users: {},
      globalNextOrderNumber: 1,
      orderStatuses: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
      paymentStatuses: ['pending', 'paid', 'failed', 'refunded'],
      deliveryTimeSlots: ['Morning (9 AM - 12 PM)', 'Afternoon (12 PM - 5 PM)', 'Evening (5 PM - 8 PM)', 'Any Time']
    };
    const data = jsonManager.safeReadJSON(ordersPath, defaultData);
    
    // Get user ID from query or default to 1
    const currentUserId = userId || '1';
    
    // Check if user exists
    if (!data.users[currentUserId]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Find and remove order from user's orders
    const orderIndex = data.users[currentUserId].orders.findIndex(o => o.id === orderId);
    
    if (orderIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Order not found'
      });
    }
    // Remove the order
    const deletedOrder = data.users[currentUserId].orders.splice(orderIndex, 1)[0];
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(ordersPath, data);
    if (!writeSuccess) {
      throw new Error('Failed to save order data');
    }
    console.log(`🗑️ Medicine order deleted for user ${currentUserId}: Order ID ${orderId}`);
    res.json({
      success: true,
      message: 'Medicine order deleted successfully',
      deletedOrder: deletedOrder,
      userId: currentUserId
    });
  } catch (error) {
    console.error('Error deleting medicine order:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting medicine order',
      error: error.message
    });
  }
});

// Medicine Kits API Endpoints

// Get all kits for a user
app.get('/api/medicine-kits', (req, res) => {
  try {
    const kitsPath = path.join(__dirname, 'medicine_kits.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      kitTypes: [],
      kitStatuses: ['requested', 'confirmed', 'preparing', 'ready', 'shipped', 'delivered', 'cancelled']
    };
    const data = jsonManager.safeReadJSON(kitsPath, defaultData);
    
    // Get current user ID from query parameter or default to 1
    const userId = req.query.userId || '1';
    
    // Get user's kits or return empty array
    const userKits = data.users[userId] ? data.users[userId].kits : [];
    
    res.json({
      success: true,
      kits: userKits,
      kitTypes: data.kitTypes,
      kitStatuses: data.kitStatuses,
      userId: userId,
      nextKitId: data.users[userId] ? data.users[userId].nextKitId : 1
    });
  } catch (error) {
    console.error('Error reading medicine kits:', error);
    res.status(500).json({ 
      success: false,
      error: 'Error reading medicine kits',
      message: 'Kits file may be corrupted. Please check server logs.',
      fallback: { kits: [], kitTypes: [], kitStatuses: [] }
    });
  }
});

// Add new medicine kit request
app.post('/api/medicine-kits', (req, res) => {
  try {
    const { kitType, quantity, details, notes, userId } = req.body;
    
    const kitsPath = path.join(__dirname, 'medicine_kits.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      kitTypes: [],
      kitStatuses: ['requested', 'confirmed', 'preparing', 'ready', 'shipped', 'delivered', 'cancelled']
    };
    const data = jsonManager.safeReadJSON(kitsPath, defaultData);
    
    // Get user ID from request or default to 1
    const currentUserId = userId || '1';
    
    // Ensure users object exists
    data.users = data.users || {};
    data.globalNextId = data.globalNextId || 1;
    
    // Initialize user if doesn't exist
    if (!data.users[currentUserId]) {
      data.users[currentUserId] = {
        userId: currentUserId,
        username: `User ${currentUserId}`,
        kits: [],
        nextKitId: 1
      };
    }
    
    // Ensure user has kits array
    data.users[currentUserId].kits = data.users[currentUserId].kits || [];
    data.users[currentUserId].nextKitId = data.users[currentUserId].nextKitId || 1;
    
    // Find kit type name
    let kitName = kitType;
    if (data.kitTypes && data.kitTypes.length > 0) {
      const kitTypeObj = data.kitTypes.find(kt => kt.value === kitType);
      if (kitTypeObj) {
        kitName = kitTypeObj.name;
      }
    }
    
    // Create new kit request
    const newKit = {
      id: data.users[currentUserId].nextKitId,
      kitType: kitType,
      kitName: kitName,
      quantity: parseInt(quantity) || 1,
      details: details || '',
      status: 'requested',
      requestDate: new Date().toISOString().split('T')[0],
      deliveryDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      notes: notes || '',
      createdAt: new Date().toISOString()
    };
    
    // Add to user's kits array
    data.users[currentUserId].kits.push(newKit);
    data.users[currentUserId].nextKitId += 1;
    data.globalNextId += 1;
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(kitsPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save kit request');
    }
    
    console.log(`📦 New medicine kit request created for user ${currentUserId}: ${kitName}`);
    
    res.json({
      success: true,
      message: 'Kit request submitted successfully',
      kit: newKit,
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error submitting kit request:', error);
    res.status(500).json({
      success: false,
      message: 'Error submitting kit request',
      error: error.message
    });
  }
});

// Update medicine kit
app.put('/api/medicine-kits/:id', (req, res) => {
  try {
    const kitId = parseInt(req.params.id);
    const { kitType, quantity, details, status, notes, userId } = req.body;
    
    const kitsPath = path.join(__dirname, 'medicine_kits.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      kitTypes: [],
      kitStatuses: ['requested', 'confirmed', 'preparing', 'ready', 'shipped', 'delivered', 'cancelled']
    };
    const data = jsonManager.safeReadJSON(kitsPath, defaultData);
    
    // Get user ID from request or default to 1
    const currentUserId = userId || '1';
    
    // Check if user exists
    if (!data.users[currentUserId]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Find and update kit in user's kits
    const kitIndex = data.users[currentUserId].kits.findIndex(k => k.id === kitId);
    
    if (kitIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Kit not found for this user'
      });
    }
    
    // Update kit
    data.users[currentUserId].kits[kitIndex] = {
      ...data.users[currentUserId].kits[kitIndex],
      kitType: kitType || data.users[currentUserId].kits[kitIndex].kitType,
      quantity: quantity ? parseInt(quantity) : data.users[currentUserId].kits[kitIndex].quantity,
      details: details !== undefined ? details : data.users[currentUserId].kits[kitIndex].details,
      status: status || data.users[currentUserId].kits[kitIndex].status,
      notes: notes !== undefined ? notes : data.users[currentUserId].kits[kitIndex].notes,
      updatedAt: new Date().toISOString()
    };
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(kitsPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save kit data');
    }
    
    console.log(`📦 Medicine kit updated for user ${currentUserId}: ID ${kitId}`);
    
    res.json({
      success: true,
      message: 'Medicine kit updated successfully',
      kit: data.users[currentUserId].kits[kitIndex],
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error updating medicine kit:', error);
    res.status(500).json({
      success: false,
      message: 'Error updating medicine kit',
      error: error.message
    });
  }
});

// Delete medicine kit
app.delete('/api/medicine-kits/:id', (req, res) => {
  try {
    const kitId = parseInt(req.params.id);
    const { userId } = req.query;
    
    const kitsPath = path.join(__dirname, 'medicine_kits.json');
    const defaultData = { 
      users: {},
      globalNextId: 1,
      kitTypes: [],
      kitStatuses: ['requested', 'confirmed', 'preparing', 'ready', 'shipped', 'delivered', 'cancelled']
    };
    const data = jsonManager.safeReadJSON(kitsPath, defaultData);
    
    // Get user ID from query or default to 1
    const currentUserId = userId || '1';
    
    // Check if user exists
    if (!data.users[currentUserId]) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }
    
    // Find and remove kit from user's kits
    const kitIndex = data.users[currentUserId].kits.findIndex(k => k.id === kitId);
    
    if (kitIndex === -1) {
      return res.status(404).json({
        success: false,
        message: 'Kit not found for this user'
      });
    }
    
    const deletedKit = data.users[currentUserId].kits[kitIndex];
    data.users[currentUserId].kits.splice(kitIndex, 1);
    
    // Save updated data
    const writeSuccess = jsonManager.safeWriteJSON(kitsPath, data);
    
    if (!writeSuccess) {
      throw new Error('Failed to save kit data');
    }
    
    console.log(`🗑️ Medicine kit deleted for user ${currentUserId}: ID ${kitId}`);
    
    res.json({
      success: true,
      message: 'Medicine kit deleted successfully',
      deletedKit: deletedKit,
      userId: currentUserId
    });
    
  } catch (error) {
    console.error('Error deleting medicine kit:', error);
    res.status(500).json({
      success: false,
      message: 'Error deleting medicine kit',
      error: error.message
    });
  }
});

// User Profile API Endpoints

// Get user profile
app.get('/api/user-profile/:userId', (req, res) => {
  try {
    const userId = req.params.userId;
    const profilePath = path.join(__dirname, 'user_profiles', `user_${userId}.json`);
    
    if (!fs.existsSync(profilePath)) {
      console.log(`📄 Profile for user ${userId} not found, returning empty profile`);
      return res.json({
        success: true,
        profile: {
          userId: userId,
          name: '',
          disease: '',
          allergy: '',
          blood_group: ''
        }
      });
    }
    
    const profileData = jsonManager.safeReadJSON(profilePath, {});
    res.json({
      success: true,
      profile: profileData
    });
  } catch (error) {
    console.error('Error reading user profile:', error);
    res.status(500).json({
      success: false,
      message: 'Error reading user profile',
      error: error.message
    });
  }
});

// Save/Update user profile
app.post('/api/user-profile/:userId', (req, res) => {
  try {
    const userId = req.params.userId;
    const { name, disease, allergy, blood_group } = req.body;
    
    // Ensure user_profiles directory exists
    const profilesDir = path.join(__dirname, 'user_profiles');
    if (!fs.existsSync(profilesDir)) {
      fs.mkdirSync(profilesDir, { recursive: true });
    }
    
    const profilePath = path.join(profilesDir, `user_${userId}.json`);
    
    // Create profile data
    const profileData = {
      userId: userId,
      name: name || '',
      disease: disease || '',
      allergy: allergy || '',
      blood_group: blood_group || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    
    // Save profile using safe JSON manager
    const writeSuccess = jsonManager.safeWriteJSON(profilePath, profileData);
    
    if (!writeSuccess) {
      throw new Error('Failed to save profile data');
    }
    
    console.log(`👤 Profile saved for user ${userId}`);
    
    res.json({
      success: true,
      message: 'Profile saved successfully',
      profile: profileData
    });
  } catch (error) {
    console.error('Error saving user profile:', error);
    res.status(500).json({
      success: false,
      message: 'Error saving user profile',
      error: error.message
    });
  }
});

// Start the Express server
const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log(`🚀 Medicine Tracker Server is running on http://localhost:${PORT}`);
  console.log(`📋 Main Dashboard: http://localhost:${PORT}/launcher.html`);
  console.log(`🔧 API Health Check: http://localhost:${PORT}/api/json-health`);
  console.log(`⚠️  Press Ctrl+C to stop the server`);
});
