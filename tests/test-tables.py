import urllib.request
import urllib.error
import json
import ssl

# Get session
print("Testing Metabase table availability...")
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
    print(f"✓ Session obtained\n")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Get tables in database 2
print("Fetching tables from Database ID 2...")
db_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/database/2',
    headers={
        'Content-Type': 'application/json',
        'X-Metabase-Session': session_id
    }
)

try:
    r = urllib.request.urlopen(db_req, context=ctx, timeout=5)
    db_info = json.loads(r.read().decode())
    tables = db_info.get('tables', [])
    
    print(f"✓ Found {len(tables)} table(s) in Database 2:\n")
    
    # Show table names
    table_names = []
    for table in tables[:20]:  # Show first 20 tables
        if isinstance(table, dict):
            tbl_name = table.get('name', 'Unknown')
            tbl_id = table.get('id', 'Unknown')
            table_names.append(tbl_name)
            print(f"  - {tbl_name} (ID: {tbl_id})")
    
    # Check for specific tables needed by KPI endpoint
    print("\n✓ Checking for required KPI tables:")
    required_tables = ['m_loan', 'm_client', 'm_loan_transaction', 'm_loan_repayment_schedule']
    for req_table in required_tables:
        if req_table in table_names:
            print(f"  ✓ {req_table} - FOUND")
        else:
            print(f"  ✗ {req_table} - NOT FOUND")
    
except urllib.error.HTTPError as e:
    error_msg = e.read().decode()
    print(f"✗ Status {e.code}: {error_msg[:500]}")
except Exception as e:
    print(f"✗ Error: {e}")
