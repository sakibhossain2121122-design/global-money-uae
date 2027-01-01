# GLOBAL MONEY UAE — EPS Add Money টিউটোরিয়াল

একবারের কার্ড পেমেন্ট সফল হলে অ্যাপের preview ব্যালেন্স একবার বাড়ে। এই টিউটোরিয়ালটি ফোনের Termux-এ চলে এবং EPS-এর উত্তর নমুনা হিসেবে তৈরি করে।

## Termux থেকে চালান

1. ZIP-টি Downloads-এ রাখুন। Termux-এ Node 24 বা নতুন সংস্করণ এবং `unzip` লাগবে।
2. একটি নতুন ফোল্ডারে ZIP খুলে টিউটোরিয়াল চালান।

```bash
cd ~
mkdir -p gm-eps-top-up-tutorial
cd gm-eps-top-up-tutorial
unzip -n /sdcard/Download/GLOBAL-MONEY-UAE-EPS-Top-Up-Tutorial.zip
node backend/examples/eps-preview-top-up.mjs
```

3. `1` লিখে Enter চাপুন। এটি **Demo Visa** দিয়ে checkout সম্পন্ন করার নমুনা।

| ধাপ | প্রত্যাশিত ফল |
| --- | --- |
| Checkout তৈরি এবং পেমেন্ট Pending | ব্যালেন্স `AED 0.00` |
| পেমেন্ট সফল এবং সার্ভারে যাচাই | ব্যালেন্স `AED 10.00` |
| একই পেমেন্ট আবার যাচাই | ব্যালেন্স `AED 10.00` |

`BDT 330.00` হলো নমুনা পেমেন্ট। নমুনা কোটের ভিত্তিতে `AED 10.00` দেখায়।

## পরীক্ষা চালান

```bash
node --test backend/test/eps-sandbox-checkout.test.mjs
```

## EPS account দিয়ে পরীক্ষার জন্য

`checkout.mjs`-এ EPS sandbox-এর hosted checkout শুরু ও সার্ভার থেকে পেমেন্ট যাচাই করার ফাংশন আছে। বাস্তব sandbox পরীক্ষার জন্য merchant-এর sandbox access, অনুমোদিত HTTPS return URLs ও EPS test card দরকার। বর্তমান টিউটোরিয়াল নমুনা provider দিয়ে চলে।

এই প্যাকেজের preview ব্যালেন্স কেবল টিউটোরিয়ালের চলমান প্রক্রিয়ায় থাকে। নিচের staging সেটআপে একই নিয়মে ডেটাবেসে preview ব্যালেন্স সংরক্ষিত হয়।

### Staging backend

প্রথমে staging database owner দিয়ে migration `033` চালান। তারপর একই database-এ `backend/sql/gm-app-permissions.sql` প্রয়োগ করুন। পেমেন্টের ফল `dev_balance_events` টেবিলে যোগ হয়। প্রতিটি EPS payment reference ও order-এর জন্য একটি credit লেখা যায়।

Sandbox চালুর জন্য আগের staging Add Money ও নির্বাচিত preview customer-এর সেটিংসের সঙ্গে এগুলো server environment-এ দিন।

| Variable | Value |
| --- | --- |
| `EPS_SANDBOX_TOP_UP_ENABLED` | `true` after sandbox configuration and migration |
| `EPS_SANDBOX_USERNAME`, `EPS_SANDBOX_PASSWORD`, `EPS_SANDBOX_HASH_KEY` | EPS sandbox credentials in the server secret store |
| `EPS_SANDBOX_MERCHANT_ID`, `EPS_SANDBOX_STORE_ID` | EPS-approved sandbox merchant and store |
| `EPS_SANDBOX_RATE_PAISA_PER_AED` | Sample quote in BDT paisa per AED, such as `3300` for `33.00` BDT/AED |
| `EPS_SANDBOX_CUSTOMER_JSON` | EPS sandbox test customer fields listed in `checkout.mjs` |

EPS Sandbox-এ `https://global-money-uae-staging-204.onrender.com/eps-sandbox/return` return URL অনুমোদন করুন। EPS-এর যাচাই করা উত্তর থেকে স্টোর ও BDT currency মিললে preview credit হয়। EPS-এর সাধারণ গাইডের response example-এ এই দুই field নেই। বাস্তব sandbox পরীক্ষায় আপনার স্টোর এই field পাঠায় কি না মিলিয়ে দেখুন।

### V14 Android source

`tools/eps-v14/apply.py` এবং `tools/eps-v14/EpsSandboxTopUp.kt` একই ফোল্ডারে রাখুন। `python apply.py <Android project root> --check` চালিয়ে V14 source মিলিয়ে নিন। এরপর `--check` ছাড়া চালালে **Add Money**-তে checkout যোগ হবে এবং versionCode `67` হবে। বর্তমান Termux পদ্ধতিতে debug APK build করুন।

অনুমোদিত preview account দিয়ে Add Money খুলুন, amount দিন এবং **Open EPS checkout** চাপুন। EPS-এর test card দিয়ে checkout শেষ হলে অ্যাপে ফিরুন। অ্যাপ পেমেন্টের ফল যাচাই করবে। Pending থাকলে **Check payment** চাপুন।
