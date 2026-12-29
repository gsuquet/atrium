const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function daysIn(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function partsOf(day: string): [number, number, number] {
  const [year = 0, month = 0, date = 0] = day.slice(0, 10).split("-").map(Number);
  return [year, month, date];
}

export function addDays(day: string, days: number): string {
  let [year, month, date] = partsOf(day);
  date += days;
  while (date > daysIn(year, month)) {
    date -= daysIn(year, month);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  const two = (number: number) => String(number).padStart(2, "0");
  return `${year}-${two(month)}-${two(date)}`;
}

export function dayInWords(day: string): string {
  const [year, month, date] = partsOf(day);
  return `${date} ${months[month - 1]} ${year}`;
}
