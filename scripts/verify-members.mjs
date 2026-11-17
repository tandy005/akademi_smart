import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { neon } from '@neondatabase/serverless';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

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

async function verify() {
  console.log('--- 1. Checking data/volleyball_db.json ---');
  const jsonPath = path.join(rootDir, 'data', 'volleyball_db.json');
  const localDb = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  console.log(`JSON Members Count: ${localDb.members.length}`);

  const localSummary = localDb.members.map((m) => {
    const oktDue = localDb.dues.find((d) => d.memberId === m.id && d.year === 2026 && d.month === 10);
    const novDue = localDb.dues.find((d) => d.memberId === m.id && d.year === 2026 && d.month === 11);
    const desDue = localDb.dues.find((d) => d.memberId === m.id && d.year === 2026 && d.month === 12);
    const oktPaid = oktDue ? oktDue.isPaid : false;
    const novPaid = novDue ? novDue.isPaid : false;
    const desPaid = desDue ? desDue.isPaid : false;

    let badge = '';
    if (oktPaid && novPaid) {
      badge = '✅ Lunas Okt-Nov' + (desPaid ? ' & Des' : '');
    } else if (oktPaid && !novPaid) {
      badge = '☑️ Blm bayar Nov';
    } else {
      badge = '☑️☑️ Blm bayar Okt & Nov';
    }

    return {
      No: m.id,
      Reg: m.registrationNumber,
      Nama: m.name,
      Okt26: oktPaid ? 'Lunas' : 'Belum',
      Nov26: novPaid ? 'Lunas' : 'Belum',
      Des26: desPaid ? 'Lunas' : 'Belum',
      Status: badge,
    };
  });
  console.table(localSummary);

  if (databaseUrl) {
    console.log('\n--- 2. Checking Neon Database ---');
    const sql = neon(databaseUrl);
    const dbMembers = await sql`
      SELECT id, registration_number, name
      FROM members
      ORDER BY id ASC;
    `;
    const dues = await sql`SELECT member_id, month, year, is_paid FROM monthly_dues WHERE year = 2026;`;

    console.log(`Neon Members Count: ${dbMembers.length}`);

    const neonSummary = dbMembers.map((m) => {
      const oktDue = dues.find((d) => d.member_id === m.id && d.month === 10);
      const novDue = dues.find((d) => d.member_id === m.id && d.month === 11);
      const desDue = dues.find((d) => d.member_id === m.id && d.month === 12);
      const oktPaid = oktDue ? oktDue.is_paid : false;
      const novPaid = novDue ? novDue.is_paid : false;
      const desPaid = desDue ? desDue.is_paid : false;

      let badge = '';
      if (oktPaid && novPaid) {
        badge = '✅ Lunas Okt-Nov' + (desPaid ? ' & Des' : '');
      } else if (oktPaid && !novPaid) {
        badge = '☑️ Blm bayar Nov';
      } else {
        badge = '☑️☑️ Blm bayar Okt & Nov';
      }

      return {
        ID: m.id,
        Reg: m.registration_number,
        Nama: m.name,
        Okt26: oktPaid ? 'Lunas' : 'Belum',
        Nov26: novPaid ? 'Lunas' : 'Belum',
        Des26: desPaid ? 'Lunas' : 'Belum',
        Status: badge,
      };
    });
    console.table(neonSummary);

    const users = await sql`SELECT id, username, name, role FROM users ORDER BY role ASC, id ASC;`;
    console.log(`Neon Users Count: ${users.length}`);
  }
}

verify().catch(console.error);
