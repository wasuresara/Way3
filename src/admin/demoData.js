export const DEMO_CLIENTS = [
  {
    id: "a1a1a1a1",
    name: "Anna Berger",
    phone: "+49 170 1112233",
    email: "anna.berger@example.com",
    altNames: ["Аня Бергер"],
    phones: ["+49 170 1112233", "+49 151 2223344"],
    emails: ["anna.berger@example.com", "anya.work@example.com"],
    inquiryCount: 3,
    bookedCount: 2,
    lastStatus: "booked",
    lastAt: "2026-12-02T14:10:00.000Z",
    conflict: false,
  },
  {
    id: "b2b2b2b2",
    name: "Marta Nowak",
    phone: "+49 160 5556677",
    email: "marta.nowak@example.com",
    altNames: ["Марта"],
    phones: ["+49 160 5556677"],
    emails: ["marta.nowak@example.com"],
    inquiryCount: 1,
    bookedCount: 0,
    lastStatus: "declined",
    lastAt: "2026-11-28T09:40:00.000Z",
    conflict: true,
  },
  {
    id: "c3c3c3c3",
    name: "Lena Krüger",
    phone: "+49 176 8889900",
    email: "lena.krueger@example.com",
    altNames: [],
    phones: ["+49 176 8889900"],
    emails: ["lena.krueger@example.com"],
    inquiryCount: 2,
    bookedCount: 1,
    lastStatus: "progress",
    lastAt: "2026-11-20T16:05:00.000Z",
    conflict: false,
  },
];

const annaAliases = [
  {
    kind: "name",
    key: "anna berger",
    value: "Anna Berger",
    firstSeen: "2026-06-12T09:00:00.000Z",
    lastSeen: "2026-12-02T14:10:00.000Z",
  },
  {
    kind: "name",
    key: "аня бергер",
    value: "Аня Бергер",
    firstSeen: "2026-09-02T11:20:00.000Z",
    lastSeen: "2026-09-02T11:20:00.000Z",
  },
  {
    kind: "phone",
    key: "491701112233",
    value: "+49 170 1112233",
    firstSeen: "2026-06-12T09:00:00.000Z",
    lastSeen: "2026-12-02T14:10:00.000Z",
  },
  {
    kind: "phone",
    key: "491512223344",
    value: "+49 151 2223344",
    firstSeen: "2026-09-02T11:20:00.000Z",
    lastSeen: "2026-09-02T11:20:00.000Z",
  },
  {
    kind: "email",
    key: "anna.berger@example.com",
    value: "anna.berger@example.com",
    firstSeen: "2026-06-12T09:00:00.000Z",
    lastSeen: "2026-12-02T14:10:00.000Z",
  },
  {
    kind: "email",
    key: "anya.work@example.com",
    value: "anya.work@example.com",
    firstSeen: "2026-09-02T11:20:00.000Z",
    lastSeen: "2026-12-02T14:10:00.000Z",
  },
];

export const DEMO_DETAILS = {
  a1a1a1a1: {
    client: {
      id: "a1a1a1a1",
      name: "Anna Berger",
      nameKey: "anna berger",
      phone: "+49 170 1112233",
      email: "anna.berger@example.com",
      aliases: annaAliases,
    },
    inquiries: [
      {
        id: "a1b2c3d4",
        createdAt: "2026-06-12T09:12:00.000Z",
        status: "booked",
        visitNo: 1,
        contactLanguage: "ru",
        date: "2026-06-18",
        time: "11:00",
        estimate: "ab 63 €",
        lines: [
          {
            category: "Schnitt",
            name: "Waschen, Schneiden, Föhnen",
            priceText: "ab 63 €",
          },
        ],
        matchFlag: "",
        anonymised: false,
        history: [
          {
            n: 1,
            at: "2026-06-12T09:12:00.000Z",
            actor: "client",
            type: "created",
            label: "создана",
          },
          {
            n: 2,
            at: "2026-06-12T09:40:00.000Z",
            actor: "@ed",
            type: "status",
            label: "статус: 🟢 Записан",
          },
        ],
      },
      {
        id: "b2c3d4e5",
        createdAt: "2026-09-02T11:20:00.000Z",
        status: "booked",
        visitNo: 2,
        contactLanguage: "de",
        date: "2026-09-09",
        time: "14:30",
        estimate: "ab 180 €",
        lines: [
          { category: "Farbe", name: "Balayage", priceText: "ab 160 €" },
          { category: "Schnitt", name: "Spitzen", priceText: "ab 25 €" },
        ],
        matchFlag: "",
        anonymised: false,
        history: [
          {
            n: 1,
            at: "2026-09-02T11:20:00.000Z",
            actor: "client",
            type: "created",
            label: "создана",
          },
          {
            n: 2,
            at: "2026-09-02T12:05:00.000Z",
            actor: "@annab",
            type: "status",
            label: "статус: 🟡 В обработке",
          },
          {
            n: 3,
            at: "2026-09-02T15:10:00.000Z",
            actor: "@ed",
            type: "status",
            label: "статус: 🟢 Записан",
          },
        ],
      },
      {
        id: "c3d4e5f6",
        createdAt: "2026-12-02T14:10:00.000Z",
        status: "booked",
        visitNo: 3,
        contactLanguage: "ru",
        date: "2026-12-06",
        time: "16:00",
        estimate: "Хочет покороче чёлку",
        lines: [{ category: "Schnitt", name: "Pony", priceText: "ab 15 €" }],
        matchFlag: "",
        anonymised: false,
        history: [
          {
            n: 1,
            at: "2026-12-02T14:10:00.000Z",
            actor: "client",
            type: "created",
            label: "создана",
          },
          {
            n: 2,
            at: "2026-12-02T14:22:00.000Z",
            actor: "@ed",
            type: "status",
            label: "статус: 🟢 Записан",
          },
        ],
      },
    ],
  },
  b2b2b2b2: {
    client: {
      id: "b2b2b2b2",
      name: "Marta Nowak",
      nameKey: "marta nowak",
      phone: "+49 160 5556677",
      email: "marta.nowak@example.com",
      aliases: [
        {
          kind: "name",
          key: "marta nowak",
          value: "Marta Nowak",
          firstSeen: "2026-11-28T09:40:00.000Z",
          lastSeen: "2026-11-28T09:40:00.000Z",
        },
        {
          kind: "name",
          key: "марта",
          value: "Марта",
          firstSeen: "2026-11-28T09:40:00.000Z",
          lastSeen: "2026-11-28T09:40:00.000Z",
        },
        {
          kind: "phone",
          key: "491605556677",
          value: "+49 160 5556677",
          firstSeen: "2026-11-28T09:40:00.000Z",
          lastSeen: "2026-11-28T09:40:00.000Z",
        },
        {
          kind: "email",
          key: "marta.nowak@example.com",
          value: "marta.nowak@example.com",
          firstSeen: "2026-11-28T09:40:00.000Z",
          lastSeen: "2026-11-28T09:40:00.000Z",
        },
      ],
    },
    inquiries: [
      {
        id: "d4e5f6a7",
        createdAt: "2026-11-28T09:40:00.000Z",
        status: "declined",
        visitNo: 1,
        contactLanguage: "pl",
        date: "2026-12-01",
        time: "12:00",
        estimate: "Только если есть окно утром",
        lines: [{ category: "Nägel", name: "Maniküre", priceText: "ab 35 €" }],
        matchFlag: "phone_over_email:a1a1a1a1",
        anonymised: false,
        history: [
          {
            n: 1,
            at: "2026-11-28T09:40:00.000Z",
            actor: "client",
            type: "created",
            label: "создана",
          },
          {
            n: 2,
            at: "2026-11-28T10:15:00.000Z",
            actor: "@ed",
            type: "status",
            label: "статус: 🔴 Отклонён",
          },
        ],
      },
    ],
  },
  c3c3c3c3: {
    client: {
      id: "c3c3c3c3",
      name: "Lena Krüger",
      nameKey: "lena krueger",
      phone: "+49 176 8889900",
      email: "lena.krueger@example.com",
      aliases: [
        {
          kind: "name",
          key: "lena krueger",
          value: "Lena Krüger",
          firstSeen: "2026-10-04T13:00:00.000Z",
          lastSeen: "2026-11-20T16:05:00.000Z",
        },
        {
          kind: "phone",
          key: "491768889900",
          value: "+49 176 8889900",
          firstSeen: "2026-10-04T13:00:00.000Z",
          lastSeen: "2026-11-20T16:05:00.000Z",
        },
        {
          kind: "email",
          key: "lena.krueger@example.com",
          value: "lena.krueger@example.com",
          firstSeen: "2026-10-04T13:00:00.000Z",
          lastSeen: "2026-11-20T16:05:00.000Z",
        },
      ],
    },
    inquiries: [
      {
        id: "e5f6a7b8",
        createdAt: "2026-10-04T13:00:00.000Z",
        status: "booked",
        visitNo: 1,
        contactLanguage: "de",
        date: "2026-10-11",
        time: "10:30",
        estimate: "",
        lines: [
          { category: "Schnitt", name: "Herrenschnitt", priceText: "ab 38 €" },
        ],
        matchFlag: "",
        anonymised: false,
        history: [
          {
            n: 1,
            at: "2026-10-04T13:00:00.000Z",
            actor: "client",
            type: "created",
            label: "создана",
          },
          {
            n: 2,
            at: "2026-10-04T13:20:00.000Z",
            actor: "@ed",
            type: "status",
            label: "статус: 🟢 Записан",
          },
        ],
      },
      {
        id: "f6a7b8c9",
        createdAt: "2026-11-20T16:05:00.000Z",
        status: "progress",
        visitNo: 2,
        contactLanguage: "de",
        date: "2026-11-27",
        time: "18:00",
        estimate: "После работы",
        lines: [{ category: "Farbe", name: "Ansatz", priceText: "ab 55 €" }],
        matchFlag: "",
        anonymised: false,
        history: [
          {
            n: 1,
            at: "2026-11-20T16:05:00.000Z",
            actor: "client",
            type: "created",
            label: "создана",
          },
          {
            n: 2,
            at: "2026-11-20T16:18:00.000Z",
            actor: "@annab",
            type: "status",
            label: "статус: 🟡 В обработке",
          },
        ],
      },
    ],
  },
};

export function sortClients(rows, sort, dir) {
  const field =
    sort === "inquiries"
      ? "inquiryCount"
      : sort === "booked"
        ? "bookedCount"
        : "lastAt";
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((left, right) => {
    const a = left[field] ?? "";
    const b = right[field] ?? "";
    if (typeof a === "number" && typeof b === "number") return (a - b) * sign;
    return String(a).localeCompare(String(b)) * sign;
  });
}

export function searchClients(rows, q, sort, dir) {
  const query = String(q || "")
    .trim()
    .toLowerCase();
  const found = rows.filter((client) => {
    if (!query) return true;
    const hay = [
      client.name,
      client.phone,
      client.email,
      ...client.altNames,
      ...client.phones,
      ...client.emails,
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(query);
  });
  return sortClients(found, sort, dir);
}
