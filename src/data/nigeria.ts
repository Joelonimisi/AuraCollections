export const NIGERIAN_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue',
  'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'FCT Abuja',
  'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi',
  'Kwara', 'Lagos', 'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo',
  'Plateau', 'Rivers', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
] as const;

/** Nigerian mobile friendly: 0803…, +234803…, 234803… (spaces/dashes ok). */
export function isValidPhone(raw: string): boolean {
  const digits = raw.replace(/[\s()-]/g, '');
  return /^(\+234|234|0)[789][01]\d{8}$/.test(digits) || /^\+[1-9]\d{7,14}$/.test(digits);
}
