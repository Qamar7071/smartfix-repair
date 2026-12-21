// Keeps `npm start` running after the emulators are up and seeded.
console.log(`
  ✅ SmartFix is running with Firebase (local emulator)

  Website        http://localhost:5000
  Firebase UI    http://localhost:4000   (see Auth users, Firestore data, Storage photos)

  Logins (password: Demo@12345)
    Shopkeeper / admin   admin@smartfix.test
    Technician           tech@smartfix.test
    Customer             ayesha@example.com

  Press Ctrl+C to stop.
`);
setInterval(() => {}, 1 << 30);
