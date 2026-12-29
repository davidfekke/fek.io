#!/usr/bin/env node

import { access, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument } from 'yaml';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const DATE_DIR_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const CUTOFF_DATE = '2015-01-01';
const MARKDOWN_EXTENSIONS = new Set(['.md', '.markdown', '.mdx']);
const execFileAsync = promisify(execFile);

const HOME = process.env.HOME ?? '';
const SD_CLI = path.join(HOME, 'Documents/cplusplus/stable-diffusion.cpp/build/bin/sd-cli');
const DIFFUSION_MODEL = path.join(HOME, 'Documents/cplusplus/stable-diffusion.cpp/models/flux-2-klein-4b-Q4_K_M.gguf');
const LLM_MODEL = path.join(HOME, 'Documents/cplusplus/stable-diffusion.cpp/models/Qwen3-4B-Q4_K_M.gguf');
const VAE_MODEL = path.join(HOME, 'Documents/cplusplus/stable-diffusion.cpp/models/flux2_ae.safetensors');

const PROMPT_TEMPLATE = `
### Image Generation Prompt Template

**Title of the Blog Post**: \${title}
**Preferred Color Scheme and Art Style**: Bright and vibrant colors to emphasize growth and sustainability; a blend of digital art and abstract styles for a modern yet organic feel. 

**Mood or Atmosphere of the Image**: Inspiring and uplifting, showcasing harmony between urban life and a science fiction like future. 

Make sure to not include the Title of the Blog Post in the image. The image should be a visual representation of the blog post's content and theme." 
`;

function generatePrompt(title) {
	return PROMPT_TEMPLATE.replace('${title}', title);
}

function extractFrontmatter(markdown) {
	const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
	return match ? match[1] : null;
}

function getCoverImage(markdownFileName) {
	const basename = path.basename(markdownFileName, path.extname(markdownFileName));
	return `./${basename}.png`;
}

function createCoverImageNode(document, coverImage) {
	const node = document.createNode(coverImage);
	node.type = 'QUOTE_DOUBLE';
	return node;
}

function getTitleFromFrontmatter(frontmatter, markdownFileName) {
	if (!frontmatter) {
		return path.basename(markdownFileName, path.extname(markdownFileName));
	}

	const document = parseDocument(frontmatter);
	const title = document.get('title');
	return typeof title === 'string' && title.trim().length > 0
		? title.trim()
		: path.basename(markdownFileName, path.extname(markdownFileName));
}

function getCoverImagePath(markdownPath, coverImageValue) {
	if (typeof coverImageValue !== 'string' || coverImageValue.trim().length === 0) {
		return path.join(
			path.dirname(markdownPath),
			`${path.basename(markdownPath, path.extname(markdownPath))}.png`,
		);
	}

	if (/^[a-z]+:\/\//i.test(coverImageValue)) {
		return null;
	}

	if (path.isAbsolute(coverImageValue)) {
		return coverImageValue;
	}

	return path.resolve(path.dirname(markdownPath), coverImageValue);
}

function addCoverImage(markdown, markdownFileName) {
	const coverImage = getCoverImage(markdownFileName);
	const frontmatter = extractFrontmatter(markdown);

	if (frontmatter === null) {
		const document = parseDocument('');
		document.set('cover_image', createCoverImageNode(document, coverImage));
		return `---\n${document.toString()}---\n${markdown}`;
	}

	const document = parseDocument(frontmatter);
	if (document.get('cover_image') === coverImage) {
		return markdown;
	}

	document.set('cover_image', createCoverImageNode(document, coverImage));
	return markdown.replace(
		/^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/,
		`---\n${document.toString()}---`,
	);
}

async function fileExists(filePath) {
	try {
		await access(filePath);
		return true;
	} catch {
		return false;
	}
}

async function generateCoverImage({ markdownPath, title, outputPath }) {
	const prompt = generatePrompt(title);
	const args = [
		'--diffusion-model',
		DIFFUSION_MODEL,
		'--llm',
		LLM_MODEL,
		'--vae',
		VAE_MODEL,
		'--prompt',
		prompt,
		'--cfg-scale',
		'1.0',
		'--sampling-method',
		'euler',
		'--steps',
		'4',
		'--width',
		'1024',
		'--height',
		'512',
		'--seed',
		'42',
		'-o',
		outputPath,
	];

	console.log(`Generating cover image for ${markdownPath}`);
	await execFileAsync(SD_CLI, args, { maxBuffer: 10 * 1024 * 1024 });
}

async function collectMarkdownFiles(dir, files = [], stats) {
	const entries = await readdir(dir, { withFileTypes: true });

	for (const entry of entries) {
		const fullPath = path.join(dir, entry.name);

		if (entry.isDirectory()) {
			await collectMarkdownFiles(fullPath, files, stats);
			continue;
		}

		if (entry.isFile() && MARKDOWN_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
			const lastFolder = path.basename(path.dirname(fullPath));
			const contents = await readFile(fullPath, 'utf8');
			const updatedContents = addCoverImage(contents, entry.name);
			const frontmatter = extractFrontmatter(updatedContents);
			const coverImagePath = getCoverImagePath(
				fullPath,
				parseDocument(frontmatter ?? '').get('cover_image'),
			);

			if (coverImagePath && !(await fileExists(coverImagePath))) {
				await generateCoverImage({
					markdownPath: fullPath,
					title: getTitleFromFrontmatter(frontmatter, entry.name),
					outputPath: coverImagePath,
				});
				stats.generatedCount += 1;
			}

			if (updatedContents !== contents) {
				await writeFile(fullPath, updatedContents);
			}

			files.push({
				file: path.posix.join(lastFolder, entry.name),
				frontmatter,
				coverImagePath,
			});
		}
	}

	return files;
}

async function findMarkdownBefore2015(dir, files = [], stats) {
	const entries = await readdir(dir, { withFileTypes: true });

	for (const entry of entries) {
		if (!entry.isDirectory()) {
			continue;
		}

		if (entry.name === 'node_modules' || entry.name === '.git') {
			continue;
		}

		const fullPath = path.join(dir, entry.name);

		if (DATE_DIR_REGEX.test(entry.name) && entry.name < CUTOFF_DATE) {
			await collectMarkdownFiles(fullPath, files, stats);
			continue;
		}

		await findMarkdownBefore2015(fullPath, files, stats);
	}

	return files;
}

const stats = { generatedCount: 0 };
const markdownFiles = await findMarkdownBefore2015(projectRoot, [], stats);

if (markdownFiles.length === 0) {
	console.log('No markdown files found before 2015-01-01.');
} else {
	markdownFiles.sort((a, b) => a.file.localeCompare(b.file));
	console.log(`Generated ${stats.generatedCount} missing cover image(s).`);
	console.log(JSON.stringify(markdownFiles, null, 2));
}
