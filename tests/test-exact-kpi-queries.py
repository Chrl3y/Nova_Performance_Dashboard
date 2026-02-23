import urllib.request
import urllib.error
import json
import ssl

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

# Get session
print("Testing KPI SQL queries with exact server.js code...\n")
auth_req = urllib.request.Request(
    'https://reports.nova.helaplus.com/api/session',
    data=json.dumps({
        'username': 'charleso@novamicrofinance.com',
        'password': 'Charleso123'
    }).encode(),
    headers={'Content-Type': 'application/json'}
)

try:
    r = urllib.request.urlopen(auth_req, context=ctx, timeout=5)
    data = json.loads(r.read().decode())
    session_id = data.get('id')
    print(f"✓ Session obtained\n")
except Exception as e:
    print(f"✗ Auth failed: {e}")
    exit(1)

# Exact SQL from server.js for 'month' period
period_where = "YEAR(l.disbursedon_date) = YEAR(CURDATE()) AND MONTH(l.disbursedon_date) = MONTH(CURDATE())"

queries = [
    ("Disbursements (month) - EXACT from server.js", f"""
        SELECT COUNT(*) AS loan_count, COALESCE(SUM(l.principal_disbursed_derived),0) AS total
        FROM m_loan l 
        WHERE {period_where}
        AND l.loan_status_id IN (300,500,602)
    """),
    ("Collections (month) - EXACT from server.js", """
        SELECT COUNT(*) AS txn_count, COALESCE(SUM(lt.amount),0) AS total
        FROM m_loan_transaction lt
        WHERE lt.transaction_type_enum = 2
        AND lt.is_reversed = 0
        AND YEAR(lt.created_date) = YEAR(CURDATE()) AND MONTH(lt.created_date) = MONTH(CURDATE())
    """),
    ("Active Loans - EXACT from server.js", """
        SELECT COUNT(*) AS active_loans,
               COUNT(DISTINCT l.client_id) AS active_clients,
               COALESCE(SUM(l.principal_outstanding_derived),0) AS total_outstanding
        FROM m_loan l WHERE l.loan_status_id = 300
    """),
]

# Test each query
for query_name, sql in queries:
    print(f"Testing: {query_name}")
    try:
        query_req = urllib.request.Request(
            'https://reports.nova.helaplus.com/api/dataset',
            data=json.dumps({
                'database': 2,
                'type': 'native',
                'native': { 'query': sql }
            }).encode(),
            headers={
                'Content-Type': 'application/json',
                'X-Metabase-Session': session_id
            }
        )
        r = urllib.request.urlopen(query_req, context=ctx, timeout=15)
        result = json.loads(r.read().decode())
        rows = result.get('data', {}).get('rows', [])
        print(f"  ✓ Success!")
        if rows:
            print(f"     Result: {rows[0]}")
        else:
            print(f"     Result: Empty (no data for this period)")
        print()
    except urllib.error.HTTPError as e:
        error_msg = e.read().decode()
        print(f"  ✗ Status {e.code}")
        print(f"     Error: {error_msg[:300]}\n")
    except Exception as e:
        print(f"  ✗ Exception: {e}\n")
