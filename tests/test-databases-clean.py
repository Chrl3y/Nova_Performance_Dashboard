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
    
    # Extract databases from 'data' key if present
    dbs = response.get('data', response) if isinstance(response, dict) else response
    dbs = dbs if isinstance(dbs, list) else [dbs]
    
    print(f"✓ Found {len(dbs)} database(s):\n")
    
    for db in dbs:
        if isinstance(db, dict):
            db_id = db.get('id')
            db_name = db.get('name', 'Unknown')
            db_engine = db.get('engine', 'Unknown')
            db_host = db.get('details', {}).get('host', 'N/A')
            db_dbname = db.get('details', {}).get('dbname', 'N/A')
            
            print(f"  Database ID: {db_id}")
            print(f"  Name: '{db_name}'")
            print(f"  Engine: {db_engine}")
            print(f"  Host: {db_host}")
            print(f"  Database Name: {db_dbname}")
            if db_id == 2:
                print(f"  ✓ This is the NOVA database (ID 2) - CORRECT!")
            print()
    
except urllib.error.HTTPError as e:
    print(f"✗ Status {e.code}: {e.read().decode()[:300]}")
