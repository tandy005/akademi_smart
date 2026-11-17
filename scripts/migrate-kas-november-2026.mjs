import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { neon } from '@neondatabase/serverless';
import bcrypt from 'bcryptjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

// 1. Read .env.local for DATABASE_URL
const envLocalPath = path.join(rootDir, '.env.local');
let databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl && fs.existsSync(envLocalPath)) {
  const envContent = fs.readFileSync(envLocalPath, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('DATABASE_URL=')) {
      databaseUrl = trimmed.slice('DATABASE_URL='.length).replace(/^["']|["']$/g, '');
      break;
    }
  }
}

process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

// 4 New members from the November 2026 recap
const newMembersToAdd = [
  {
    id: 'm-20',
    registrationNumber: 'SMART-2026-020',
    name: 'Cinta',
    age: 14,
    gender: 'Putri',
    birthDate: '2012-01-01',
    phone: '081234567820',
    parentPhone: '081234567820',
    position: 'All-Round',
    category: 'U-15',
    status: 'Aktif',
    joinDate: '2026-10-01',
    address: 'Sidoarjo',
    notes: 'Anggota Baru',
  },
  {
    id: 'm-21',
    registrationNumber: 'SMART-2026-021',
    name: 'Arya',
    age: 15,
    gender: 'Putra',
    birthDate: '2011-01-01',
    phone: '081234567821',
    parentPhone: '081234567821',
    position: 'All-Round',
    category: 'U-15',
    status: 'Aktif',
    joinDate: '2026-10-01',
    address: 'Sidoarjo',
    notes: 'Anggota Baru',
  },
  {
    id: 'm-22',
    registrationNumber: 'SMART-2026-022',
    name: 'Arsyad',
    age: 15,
    gender: 'Putra',
    birthDate: '2011-01-01',
    phone: '081234567822',
    parentPhone: '081234567822',
    position: 'All-Round',
    category: 'U-15',
    status: 'Aktif',
    joinDate: '2026-10-01',
    address: 'Sidoarjo',
    notes: 'Anggota Baru',
  },
  {
    id: 'm-23',
    registrationNumber: 'SMART-2026-023',
    name: 'Nopall',
    age: 15,
    gender: 'Putra',
    birthDate: '2011-01-01',
    phone: '081234567823',
    parentPhone: '081234567823',
    position: 'All-Round',
    category: 'U-15',
    status: 'Aktif',
    joinDate: '2026-10-01',
    address: 'Sidoarjo',
    notes: 'Anggota Baru',
  },
];

async function runMigration() {
  console.log('🚀 Starting Kas Migration for November 2026...');

  const jsonPath = path.join(rootDir, 'data', 'volleyball_db.json');
  const db = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  // 1. Add new members if not exist
  for (const newM of newMembersToAdd) {
    const exists = db.members.some((m) => m.id === newM.id || m.registrationNumber === newM.registrationNumber);
    if (!exists) {
      console.log(`➕ Adding new member: ${newM.name} (${newM.registrationNumber})`);
      db.members.push(newM);
    }
  }

  // Ensure dues exist for all members for 2026 months 10, 11, 12
  const monthlyAmount = db.monthlyDueAmount || 10000;
  for (const m of db.members) {
    for (let month = 10; month <= 12; month++) {
      const dueId = `due-${m.id}-2026-${month}`;
      const existing = db.dues.find((d) => d.id === dueId);
      if (!existing) {
        db.dues.push({
          id: dueId,
          memberId: m.id,
          month: month,
          year: 2026,
          amount: monthlyAmount,
          isPaid: false,
        });
      }
    }
  }

  // Helper to mark a due paid
  const markDuePaid = (memberId, month, year, amount, paidAt, receiptNumber, note = 'Lunas') => {
    const dueId = `due-${memberId}-${year}-${month}`;
    let due = db.dues.find((d) => d.id === dueId);
    if (!due) {
      due = {
        id: dueId,
        memberId,
        month,
        year,
        amount,
        isPaid: true,
        paidAt,
        paymentMethod: 'Tunai',
        receiptNumber,
        note,
      };
      db.dues.push(due);
    } else {
      due.isPaid = true;
      due.amount = amount;
      due.paidAt = paidAt;
      due.paymentMethod = due.paymentMethod || 'Tunai';
      due.receiptNumber = due.receiptNumber || receiptNumber;
      due.note = due.note || note;
    }

    // Ensure transaction exists
    const txId = `tx-due-${dueId}`;
    const member = db.members.find((m) => m.id === memberId);
    const memberName = member ? member.name : memberId;
    const existingTx = db.transactions.find((t) => t.id === txId || t.relatedDueId === dueId);
    if (!existingTx) {
      db.transactions.push({
        id: txId,
        type: 'INCOME',
        category: 'Iuran Kas',
        amount: amount,
        description: `Iuran Kas Bulan ${month}/${year} - ${memberName}`,
        date: paidAt.split('T')[0],
        relatedDueId: dueId,
        receiptNumber,
        recordedBy: 'Bendahara Kas',
      });
      console.log(`💵 Added transaction for ${memberName} (${month}/${year}): Rp ${amount}`);
    }
  };

  // 2. Apply November 2026 Updates
  // Existing members newly paid for November 2026:
  // Keke (m-11)
  markDuePaid('m-11', 11, 2026, 10000, '2026-11-10T08:00:00.000Z', 'KWT-202611-m-11-829', 'Lunas');
  // Fajar (m-12)
  markDuePaid('m-12', 11, 2026, 10000, '2026-11-10T08:00:00.000Z', 'KWT-202611-m-12-968', 'Lunas');
  // Taufiq (m-15)
  markDuePaid('m-15', 11, 2026, 10000, '2026-11-10T08:00:00.000Z', 'KWT-202611-m-15-409', 'Lunas');
  // Acin (m-1)
  markDuePaid('m-1', 11, 2026, 10000, '2026-11-10T08:00:00.000Z', 'KWT-202611-m-1-250', 'Lunas');

  // New member Cinta (m-20) - ✅ (Okt & Nov 2026)
  markDuePaid('m-20', 10, 2026, 10000, '2026-10-19T09:00:00.000Z', 'KWT-202610-m-20-101', 'Lunas');
  markDuePaid('m-20', 11, 2026, 10000, '2026-11-10T08:00:00.000Z', 'KWT-202611-m-20-102', 'Lunas');

  // New member Arya (m-21) - ✅ (Okt & Nov 2026)
  markDuePaid('m-21', 10, 2026, 10000, '2026-10-19T09:00:00.000Z', 'KWT-202610-m-21-201', 'Lunas');
  markDuePaid('m-21', 11, 2026, 10000, '2026-11-10T08:00:00.000Z', 'KWT-202611-m-21-202', 'Lunas');

  // Save to local JSON
  fs.writeFileSync(jsonPath, JSON.stringify(db, null, 2), 'utf8');
  console.log('✅ Updated data/volleyball_db.json successfully!');

  // 3. Migrate & Sync to Neon PostgreSQL
  if (databaseUrl) {
    console.log('\n🚀 Connecting to Neon PostgreSQL...');
    const sql = neon(databaseUrl);

    // Upsert all members into Neon
    console.log('📥 Upserting members to Neon...');
    for (const m of db.members) {
      await sql`
        INSERT INTO members (
          id, registration_number, name, gender, birth_date,
          phone, parent_phone, position, category,
          status, join_date, address, notes
        ) VALUES (
          ${m.id}, ${m.registrationNumber}, ${m.name}, ${m.gender}, ${m.birthDate},
          ${m.phone}, ${m.parentPhone}, ${m.position}, ${m.category},
          ${m.status}, ${m.joinDate}, ${m.address}, ${m.notes}
        )
        ON CONFLICT (id) DO UPDATE SET
          registration_number = EXCLUDED.registration_number,
          name = EXCLUDED.name,
          gender = EXCLUDED.gender,
          birth_date = EXCLUDED.birth_date,
          phone = EXCLUDED.phone,
          parent_phone = EXCLUDED.parent_phone,
          position = EXCLUDED.position,
          category = EXCLUDED.category,
          status = EXCLUDED.status,
          join_date = EXCLUDED.join_date,
          address = EXCLUDED.address,
          notes = EXCLUDED.notes;
      `;
    }
    console.log(`✅ ${db.members.length} members synced to Neon!`);

    // Create user login accounts for all members with username smart<name>09
    console.log('👤 Seeding/updating user accounts in Neon...');
    const salt = await bcrypt.genSalt(10);
    const athletePassHash = await bcrypt.hash('atlet123', salt);

    for (const m of db.members) {
      const cleanName = m.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const username = `smart${cleanName}09`;
      await sql`
        INSERT INTO users (id, username, password_hash, name, role, member_id)
        VALUES (${'u-' + m.id}, ${username}, ${athletePassHash}, ${m.name}, 'MEMBER', ${m.id})
        ON CONFLICT (username) DO UPDATE SET
          name = EXCLUDED.name,
          member_id = EXCLUDED.member_id;
      `;
    }
    console.log('✅ User accounts created/updated in Neon!');

    // Sync all dues to Neon
    console.log('💳 Syncing monthly dues to Neon...');
    for (const d of db.dues) {
      await sql`
        INSERT INTO monthly_dues (
          id, member_id, month, year, amount, is_paid,
          paid_at, payment_method, receipt_number, note
        ) VALUES (
          ${d.id}, ${d.memberId}, ${d.month}, ${d.year}, ${d.amount}, ${d.isPaid},
          ${d.paidAt || null}, ${d.paymentMethod || null}, ${d.receiptNumber || null}, ${d.note || null}
        )
        ON CONFLICT (id) DO UPDATE SET
          is_paid = EXCLUDED.is_paid,
          amount = EXCLUDED.amount,
          paid_at = EXCLUDED.paid_at,
          payment_method = EXCLUDED.payment_method,
          receipt_number = EXCLUDED.receipt_number,
          note = EXCLUDED.note;
      `;
    }
    console.log(`✅ ${db.dues.length} monthly dues synced to Neon!`);

    // Sync transactions to Neon
    console.log('💰 Syncing transactions to Neon...');
    for (const t of db.transactions) {
      await sql`
        INSERT INTO transactions (
          id, type, category, amount, description, date,
          related_due_id, receipt_number, recorded_by
        ) VALUES (
          ${t.id}, ${t.type}, ${t.category}, ${t.amount}, ${t.description}, ${t.date},
          ${t.relatedDueId || null}, ${t.receiptNumber || null}, ${t.recordedBy}
        )
        ON CONFLICT (id) DO UPDATE SET
          amount = EXCLUDED.amount,
          description = EXCLUDED.description,
          date = EXCLUDED.date,
          related_due_id = EXCLUDED.related_due_id,
          receipt_number = EXCLUDED.receipt_number,
          recorded_by = EXCLUDED.recorded_by;
      `;
    }
    console.log(`✅ ${db.transactions.length} transactions synced to Neon!`);
  }

  console.log('\n🎉 Kas November 2026 migration completed successfully!');
}

runMigration().catch((err) => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
