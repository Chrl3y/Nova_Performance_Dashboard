import urllib.request
import urllib.error
import json

req = urllib.request.Request(
    'http://reports.nova.helaplus.com/api/session',
    data=json.dumps({
        'username': 'charleso@novamicrofinance.com',
        'password': 'Charleso123'
    }).encode(),
    headers={'Content-Type': 'application/json'}
)

try:
    r = urllib.request.urlopen(req, timeout=5)
    print('Status: 200')
    data = json.loads(r.read().decode())
    print('Session ID:', data.get('id', 'ERROR')[:20] + '...')
except urllib.error.HTTPError as e:
    print(f'Status: {e.code}')
    print(e.read().decode()[:2000])
except Exception as e:
    print(f'Error: {e}')
