export function validateLocation(value: unknown): void {
	if (value === undefined || value === '') return;
	if (typeof value !== 'string' || value.length > 2048 || /\p{Cc}/u.test(value)) {
		throw new Error('Angiv en adresse eller et mødelink på højst 2.048 tegn.');
	}
	if (/^[a-z][a-z0-9+.-]*:/i.test(value.trim()) || value.trim().startsWith('//')) {
		try {
			const url = new URL(value);
			if (/^https:\/\//i.test(value.trim()) && url.hostname && !url.username && !url.password) return;
		} catch { /* Show the same hint for malformed and unsupported links. */ }
		throw new Error('Brug et gyldigt mødelink, der begynder med https://.');
	}
}

export function validateIssue(value: unknown): void {
	if (value === undefined) return;
	validateLocation(value);
	if (typeof value !== 'string' || !/^https:\/\/[^?#\s]+\/issues\/[1-9]\d*$/.test(value)) throw new Error('Ugyldigt link til et issue.');
}
