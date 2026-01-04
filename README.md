# AutoCart

A Node.js/TypeScript CLI tool that monitors Shopify stores for product availability and sends instant notifications when items matching your criteria become available.

## Features

- **Real-time Monitoring** - Polls Shopify `/products.json` API at configurable intervals
- **Smart Matching** - Filter by keywords, color priority, and size priority
- **Instant Notifications**
  - Desktop notifications (clickable - opens add-to-cart URL)
  - Email notifications via Resend or SMTP
- **Direct Cart Links** - One-click add to cart from notifications
- **Session Persistence** - Maintains cookies between runs
- **Test/Prod Modes** - Separate email recipient lists for testing

## Installation

```bash
# Clone the repository
git clone https://github.com/tshoemake/autocart.git
cd autocart

# Install dependencies
npm install

# Copy example config
cp config/config.example.json config/config.json

# Edit config with your settings
# (see Configuration section below)
```

## Configuration

Edit `config/config.json`:

```json
{
  "mode": "test",
  "store": {
    "baseUrl": "https://your-shopify-store.com",
    "productsEndpoint": "/products.json",
    "cartAddEndpoint": "/cart/add.js",
    "cartEndpoint": "/cart.js"
  },
  "monitor": {
    "pollingIntervalMs": 3000,
    "maxRetries": 3,
    "retryDelayMs": 1000,
    "timeout": 10000
  },
  "targets": [
    {
      "keywords": ["hoodie"],
      "colorPriority": ["Black", "Navy"],
      "sizePriority": ["M", "S", "L"],
      "quantity": 1,
      "enabled": true,
      "addOnce": true
    }
  ],
  "sizePriority": ["M", "S", "L"],
  "notifications": {
    "desktop": true,
    "sound": true,
    "email": {
      "enabled": true,
      "provider": "resend",
      "resendApiKey": "re_your_api_key",
      "from": "AutoCart <noreply@yourdomain.com>",
      "testUsers": ["test@example.com"],
      "prodUsers": ["you@example.com"]
    }
  }
}
```

### Configuration Options

| Option | Description |
|--------|-------------|
| `mode` | `"test"` or `"prod"` - determines which email list to use |
| `store.baseUrl` | Shopify store URL |
| `monitor.pollingIntervalMs` | How often to check for updates (ms) |
| `targets[].keywords` | Product title keywords to match |
| `targets[].colorPriority` | Preferred colors in order |
| `targets[].sizePriority` | Preferred sizes in order |
| `targets[].addOnce` | Only notify once per variant |

## Usage

```bash
# Development mode
npm run dev -- start

# Or use the start script (Windows)
start.bat
```

When a matching product is found:
1. Desktop notification pops up
2. Click notification → browser opens with item in cart
3. Complete checkout manually

## Email Setup (Resend)

1. Sign up at [resend.com](https://resend.com)
2. Get your API key
3. Add to config: `notifications.email.resendApiKey`

## How It Works

```
Poll /products.json → Detect changes → Match against targets
                                              ↓
                              Find best variant (color → size priority)
                                              ↓
                              Send notification with cart link
```

## Disclaimer

This tool is provided for educational and personal use. Users are responsible for:

- Compliance with applicable Terms of Service
- Responsible usage and rate limiting
- Any consequences of automated interactions with third-party websites

The authors are not responsible for any misuse of this software or violations of third-party Terms of Service.

## License

MIT
