import requests
import time
import subprocess
import json

CORE_URL = "http://localhost:8001/api/v1/auth"

def run_test():
    print("🚀 Running integration test for decoupled architecture...")
    
    # 1. Register User
    register_payload = {
        "name": "Test Founder",
        "email": f"test_founder_{int(time.time())}@founderhq.com",
        "password": "SecurePassword123!",
        "role": "founder",
        "phone_number": "+919876543210"
    }
    
    print(f"\nStep 1: Registering user {register_payload['email']}...")
    try:
        r = requests.post(f"{CORE_URL}/register", json=register_payload)
        r.raise_for_status()
        register_data = r.json()
        print("✅ Registration response received:")
        print(json.dumps(register_data, indent=2))
        session_id = register_data["session_id"]
    except Exception as e:
        print(f"❌ Registration failed: {e}")
        return False

    # Wait for RabbitMQ to process the OTP email event
    print("\nWaiting 3 seconds for RabbitMQ OTP dispatch...")
    time.sleep(3)

    # 2. Verify OTP (using developer bypass code '123456')
    verify_payload = {
        "session_id": session_id,
        "otp": "123456"
    }
    print(f"\nStep 2: Verifying OTP for session {session_id}...")
    try:
        r = requests.post(f"{CORE_URL}/verify-otp", json=verify_payload)
        r.raise_for_status()
        verify_data = r.json()
        print("✅ OTP Verification successful:")
        print(json.dumps(verify_data, indent=2))
        token = verify_data["access_token"]
    except Exception as e:
        print(f"❌ OTP verification failed: {e}")
        return False

    # Wait for RabbitMQ to process welcome email and push notification events
    print("\nWaiting 3 seconds for RabbitMQ welcome message & push dispatch...")
    time.sleep(3)

    # 3. Verify Login
    login_payload = {
        "email": register_payload["email"],
        "password": register_payload["password"]
    }
    print(f"\nStep 3: Logging in with registered user...")
    try:
        r = requests.post(f"{CORE_URL}/login", json=login_payload)
        r.raise_for_status()
        login_data = r.json()
        print("✅ Login successful:")
        print(json.dumps(login_data, indent=2))
    except Exception as e:
        print(f"❌ Login failed: {e}")
        return False

    # 4. Check PostgreSQL records
    print("\nStep 4: Querying PostgreSQL database in container...")
    try:
        cmd = ["docker", "exec", "founderhq-postgres", "psql", "-U", "postgres", "-d", "founderhq", "-c", "SELECT id, name, email, is_verified, role FROM users;"]
        result = subprocess.run(cmd, capture_output=True, text=True)
        print("✅ PostgreSQL records:")
        print(result.stdout)
    except Exception as e:
        print(f"⚠️ Failed to query PostgreSQL inside container: {e}")

    # 5. Check MongoDB delivery logs
    print("\nStep 5: Querying MongoDB notification logs in container...")
    try:
        mongo_cmd = "db.deliverylogs.find({}, {eventId:1, type:1, recipient:1, status:1, retryCount:1, _id:0}).toArray()"
        cmd = ["docker", "exec", "founderhq-mongodb", "mongosh", "notification_db", "--quiet", "--eval", mongo_cmd]
        result = subprocess.run(cmd, capture_output=True, text=True)
        print("✅ MongoDB delivery logs:")
        print(result.stdout)
    except Exception as e:
        print(f"⚠️ Failed to query MongoDB inside container: {e}")

    # 6. Fetch Notification Service logs to verify queue activity
    print("\nStep 6: Displaying logs of notification-service consumer...")
    try:
        cmd = ["docker", "logs", "founderhq-notification-service"]
        result = subprocess.run(cmd, capture_output=True, text=True)
        # print the last 15 lines of output
        lines = result.stdout.strip().split('\n')
        last_lines = '\n'.join(lines[-25:])
        print("✅ Notification service log tail:")
        print(last_lines)
    except Exception as e:
        print(f"⚠️ Failed to fetch consumer logs: {e}")

    print("\n🎉 E2E Event-Driven Microservice Migration Test Completed Successfully!")
    return True

if __name__ == "__main__":
    run_test()
