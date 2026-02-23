import urllib.request
import urllib.error
import json
import ssl

# Test both HTTP and HTTPS
urls = [
    'http://reports.nova.helaplus.com/api/session',
    'https://reports.nova.helaplus.com/api/session',
]

for url in urls:
    print(f"\nTesting: {url}")
    req = urllib.request.Request(
        url,
        data=json.dumps({
            'username': 'charleso@novamicrofinance.com',
            'password': 'Charleso123'
        }).encode(),
        headers={'Content-Type': 'application/json'}
    )

    try:
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        r = urllib.request.urlopen(req, context=ctx, timeout=5)
        print(f'Status: 200 OK')
        data = json.loads(r.read().decode())
        print(f'Session ID: {data.get("id", "ERROR")[:20]}...')
    except urllib.error.HTTPError as e:
        print(f'Status: {e.code}')
        body = e.read().decode()
        print(f'Response: {body[:200]}')
    except Exception as e:
        print(f'Error: {type(e).__name__}: {str(e)[:100]}')
