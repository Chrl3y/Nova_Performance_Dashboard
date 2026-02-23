import urllib.request
import urllib.error
import json
import ssl

# Get session
print("Getting Metabase session and checking databases...")
auth_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/session',
    data=json.dumps({
        'username': 'charleso@novamicrofinance.com',
        'password': 'Charleso123'
    }).encode(),
    headers={'Content-Type': 'application/json'}
)

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

try:
    r = urllib.request.urlopen(auth_req, context=ctx, timeout=5)
    data = json.loads(r.read().decode())
    session_id = data.get('id')
    print(f"✓ Session ID: {session_id[:20]}...\n")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Get list of databases
print("Fetching list of available databases...")
db_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/database',
    headers={
        'Content-Type': 'application/json',
        'X-Metabase-Session': session_id
    }
)

try:
    r = urllib.request.urlopen(db_req, context=ctx, timeout=5)
    response = json.loads(r.read().decode())
    
    # Handle both list and dict responses
    dbs = response if isinstance(response, list) else [response]
    
    print(f"✓ Found {len(dbs)} database(s):\n")
    for db in dbs:
        if isinstance(db, dict):
            print(f"  ID: {db.get('id')}")
            print(f"  Name: {db.get('name')}")
            print(f"  Engine: {db.get('engine')}")
            print(f"  Details: {db}")
            print()
except urllib.error.HTTPError as e:
    print(f"✗ Status {e.code}: {e.read().decode()[:300]}")
except Exception as e:
    print(f"✗ Error: {type(e).__name__}: {e}")
