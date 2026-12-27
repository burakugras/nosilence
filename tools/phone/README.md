# phone

The app on a real phone, over the home network, from the development stack.
Browsers give encryption, the microphone and the clipboard only to secure pages,
and the development servers listen on 127.0.0.1 only; `serve.mjs` is one HTTPS
port on this machine's own address in front of them.

What is reachable from the network while it runs: the client, `/api`,
`/socket`, LiveKit's signalling and file storage (each asks for its own token or
signed address), and the certificate. The database, `/dev` and everything else
stay on this machine. Only on a network you trust, and stop it afterwards.

## Run

With the development stack up (Phoenix on 4000, Docker services):

```sh
# Calls too: the media ports on this address (192.168.1.10 stands for it).
cd infra
PHONE_HOST=192.168.1.10 docker compose -f docker-compose.yml -f docker-compose.phone.yml up -d livekit
cd ../tools/phone
node serve.mjs            # or: node serve.mjs 192.168.1.10
```

Windows Firewall has to let the local network in, in an administrator's
PowerShell:

```powershell
New-NetFirewallRule -DisplayName "Nosilence phone test" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5443,5480,7881 -RemoteAddress LocalSubnet
New-NetFirewallRule -DisplayName "Nosilence phone test" -Direction Inbound -Action Allow -Protocol UDP -LocalPort 7882 -RemoteAddress LocalSubnet
```

On an iPhone, once (Safari, on the same Wi-Fi):

1. Open `http://192.168.1.10:5480` and allow the profile's download.
2. Settings > General > VPN & Device Management: install "Nosilence phone test".
3. Settings > General > About > Certificate Trust Settings: turn it on.
4. Open `https://192.168.1.10:5443`.

The certificate is for this one address and 30 days. The key that signed it is
deleted at once, so no other site can be given one the phone would accept.

The terminal shows the page's errors, what the browser can do and the screen's
size (`[phone]`), never what is on the screen. After a change to the client,
start `serve.mjs` again.

## Afterwards

```sh
cd infra && docker compose up -d livekit    # media back on 127.0.0.1
```

```powershell
Remove-NetFirewallRule -DisplayName "Nosilence phone test"
```

On the phone, remove the profile under VPN & Device Management.
