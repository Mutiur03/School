/** School calendar day (YYYY-MM-DD, Asia/Dhaka) of any date input. */
export const schoolDay = (date: string | Date) =>
  new Date(date).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Dhaka',
  });
