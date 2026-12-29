const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Slot = require('../models/Slot');
const { generatePrivateShaKey } = require('../utils/openssl');

async function seed() {
  await connectDB();

  const adminEmail = 'admin@example.com';
  let admin = await User.findOne({ email: adminEmail }).select('+privateShaKey');
  if (!admin) {
    admin = await User.create({
      name: 'System Admin',
      email: adminEmail,
      passwordHash: await bcrypt.hash('Admin@1234', 12),
      authProvider: 'local',
      role: 'admin',
      department: 'Operations',
      privateShaKey: await generatePrivateShaKey(),
      keyGeneratedAt: new Date(),
    });
    console.log(`[seed] Created admin user: ${adminEmail} / Admin@1234`);
  } else {
    console.log(`[seed] Admin user already exists: ${adminEmail}`);
  }

  const today = new Date().toISOString().slice(0, 10);
  const sampleSlots = [
    {
      slotId: 'SLOT-MORNING-01',
      title: 'Morning Check-In',
      description: 'Daily team morning attendance session',
      date: today,
      startTime: '08:00',
      endTime: '12:00',
      location: 'Main Atrium',
      capacity: 100,
      status: 'active',
    },
    {
      slotId: 'SLOT-WORKSHOP-02',
      title: 'Engineering Sync & Demo',
      description: 'Weekly engineering demo and Q&A',
      date: today,
      startTime: '13:00',
      endTime: '17:00',
      location: 'Room 4B',
      capacity: 40,
      status: 'active',
    },
    {
      slotId: 'SLOT-EVENING-03',
      title: 'Evening Wrap-Up',
      description: 'End-of-day sign-out session',
      date: today,
      startTime: '17:30',
      endTime: '22:00',
      location: 'Conference Hall A',
      capacity: 60,
      status: 'scheduled',
    },
  ];

  for (const data of sampleSlots) {
    const existing = await Slot.findOne({ slotId: data.slotId });
    if (!existing) {
      await Slot.create({
        ...data,
        createdBy: admin._id,
        createdByEmail: admin.email,
      });
      console.log(`[seed] Created slot: ${data.slotId}`);
    }
  }

  await disconnectDB();
  console.log('[seed] Done.');
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});

