import urllib.request
import urllib.error
import json
import time

print("Starting KPI endpoint test...")
print("Waiting for server to be ready...")
time.sleep(2)

try:
    print("\nTesting: GET http://localhost:3000/api/nova/kpis?period=month")
    r = urllib.request.urlopen('http://localhost:3000/api/nova/kpis?period=month', timeout=10)
    status = r.status
    data = json.loads(r.read().decode())
    
    print(f"✓ SUCCESS! Status: {status}")
    print(f"✓ Response: {json.dumps(data, indent=2)[:500]}")
    
except urllib.error.HTTPError as e:
    status = e.code
    error_resp = e.read().decode()
    print(f"✗ HTTP Error {status}")
    print(f"✗ Response: {error_resp[:500]}")
    
    try:
        error_json = json.loads(error_resp)
        if 'error' in error_json:
            print(f"✗ Error message: {error_json['error']}")
    except:
        pass
        
except Exception as e:
    print(f"✗ Exception: {type(e).__name__}: {e}")
