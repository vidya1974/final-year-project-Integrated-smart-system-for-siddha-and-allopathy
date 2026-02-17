<?php
$servername = "localhost";
$username = "root"; // your MySQL username
$password = "";     // your MySQL password
$dbname = "medical_profile";

// Create connection
$conn = new mysqli($servername, $username, $password, $dbname);

// Check connection
if ($conn->connect_error) {
    die("Connection failed: " . $conn->connect_error);
}

// Get form values
$name = $_POST['name'] ?? '';
$disease = $_POST['disease'] ?? '';
$allergy = $_POST['allergy'] ?? '';
$blood_group = $_POST['blood'] ?? '';

// Insert into database
$sql = "INSERT INTO user_profile (name, disease, allergy, blood_group) VALUES (?, ?, ?, ?)";
$stmt = $conn->prepare($sql);
$stmt->bind_param("ssss", $name, $disease, $allergy, $blood_group);

if ($stmt->execute()) {
    echo "<script>alert('✅ Your profile is successfully updated!');window.location.href='profile.html';</script>";
} else {
    echo "Error: " . $conn->error;
}
$stmt->close();
$conn->close();
?>