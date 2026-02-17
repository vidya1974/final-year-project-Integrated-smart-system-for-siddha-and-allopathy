const fs = require('fs');
const path = require('path');

console.log('🔍 Debugging Login Storage...');

// Test 1: Check if login_data.json exists and is readable
const loginDataPath = path.join(__dirname, 'login_data.json');
console.log('📁 Login data path:', loginDataPath);

try {
    if (fs.existsSync(loginDataPath)) {
        console.log('✅ login_data.json exists');
        const content = fs.readFileSync(loginDataPath, 'utf8');
        console.log('📄 Current content:', content);
        
        const data = JSON.parse(content);
        console.log('📊 Parsed data:', data);
    } else {
        console.log('❌ login_data.json does not exist');
    }
} catch (error) {
    console.error('❌ Error reading login_data.json:', error.message);
}

// Test 2: Try to write test data
console.log('\n🧪 Testing write operation...');
try {
    const testData = {
        users: [
            {
                id: 1,
                username: "Test User",
                email: "test@example.com",
                phone: "1234567890",
                age: 25,
                loginTime: new Date().toISOString(),
                timestamp: Date.now()
            }
        ],
        nextId: 2
    };
    
    fs.writeFileSync(loginDataPath, JSON.stringify(testData, null, 2));
    console.log('✅ Test data written successfully');
    
    // Verify the write
    const verifyContent = fs.readFileSync(loginDataPath, 'utf8');
    console.log('📄 Verified content:', verifyContent);
    
} catch (error) {
    console.error('❌ Error writing test data:', error.message);
}

console.log('\n✅ Debug complete!');
