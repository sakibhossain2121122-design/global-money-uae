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

এই প্যাকেজের preview ব্যালেন্স কেবল টিউটোরিয়ালের চলমান প্রক্রিয়ায় থাকে। Android অ্যাপ ও Render-এ নতুন checkout route সংযোগ করতে প্রকল্পের বর্তমান Android source এবং merchant sandbox configuration লাগবে।
