import {choices, recipes, type Recipe} from './recipes';
import {filmName} from './settings';

/** Lowercase letters and digits only, so "X-TRA" and "xtra" are the same. */
function plain(text: string) {
	return text
		.normalize('NFD')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
}

function words(text: string) {
	return text.split(/\s+/).map(plain).filter(Boolean);
}

const index = recipes.map((recipe, i) => {
	const title = words(recipe.title);
	const extra = words(
		`${recipe.use} ${recipe.group} ${filmName(choices[i]!.settings)} ${recipe.group === 'B&W' ? 'black and white mono' : ''}`,
	);
	// The rest of the text from each word on, so a typo can run over a space
	const starts = [title, extra].flatMap(list => list.map((_, at) => list.slice(at).join('')));
	return {recipe, title, all: [...title, ...extra], joined: title.join(''), starts};
});

/** How many typos turn what they typed into the start of this text. Swapped letters count as one. */
function typos(typed: string, text: string) {
	let before: number[] = [];
	let last = Array.from({length: text.length + 1}, (_, i) => i);
	for (let i = 1; i <= typed.length; i++) {
		const row = [i];
		for (let j = 1; j <= text.length; j++) {
			const same = typed[i - 1] === text[j - 1];
			let cost = Math.min(last[j]! + 1, row[j - 1]! + 1, last[j - 1]! + (same ? 0 : 1));
			if (i > 1 && j > 1 && typed[i - 1] === text[j - 2] && typed[i - 2] === text[j - 1]) {
				cost = Math.min(cost, before[j - 2]! + 1);
			}
			row.push(cost);
		}
		before = last;
		last = row;
	}
	return Math.min(...last);
}

/** Short words and film speeds have to be right, or everything would match. */
function allowed(typed: string) {
	if (typed.length < 4 || /^\d+$/.test(typed)) return 0;
	return typed.length < 7 ? 1 : 2;
}

/** The looks that match, best first. It only allows for typos when nothing matches as typed. */
export function search(query: string): readonly Recipe[] {
	const typed = words(query);
	const joined = typed.join('');
	if (joined === '') return recipes;

	const has = (list: readonly string[]) =>
		typed.every(word => list.some(other => other.includes(word)));

	const rank = (score: (entry: (typeof index)[number]) => number) =>
		index
			.map(entry => ({recipe: entry.recipe, score: score(entry)}))
			.filter(({score}) => score < Infinity)
			.sort((a, b) => a.score - b.score)
			.map(({recipe}) => recipe);

	const exact = rank(entry =>
		entry.joined.includes(joined) ? 0 : has(entry.title) ? 1 : has(entry.all) ? 2 : Infinity,
	);
	if (exact.length > 0) return exact;

	return rank(({starts}) => {
		const miss = (word: string) => {
			const fewest = Math.min(...starts.map(start => typos(word, start)));
			return fewest <= allowed(word) ? fewest : Infinity;
		};
		return Math.min(
			miss(joined),
			typed.reduce((sum, word) => sum + miss(word), 0),
		);
	});
}
