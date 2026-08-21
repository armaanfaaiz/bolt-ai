import { Step, StepType } from './types';

export function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#60;/g, '<')
    .replace(/&#62;/g, '>')
    .replace(/&#38;/g, '&');
}

export function parseXml(response: string): Step[] {
  if (!response) return [];
  const steps: Step[] = [];
  let stepId = 1;

  const artifactRegex = /<boltArtifact\s*([^>]*)>([\s\S]*?)<\/boltArtifact>/g;
  let artifactMatch;

  while ((artifactMatch = artifactRegex.exec(response)) !== null) {
    const [, artifactAttrs, xmlContent] = artifactMatch;
    const titleMatch = artifactAttrs.match(/title=["']([^"']*)["']/);
    const artifactTitle = titleMatch ? titleMatch[1] : 'Project Files';

    steps.push({
      id: stepId++,
      title: artifactTitle,
      description: '',
      type: StepType.CreateFolder,
      status: 'pending'
    });

    const actionRegex = /<boltAction\s+([^>]*)>([\s\S]*?)<\/boltAction>/g;
    let actionMatch;

    while ((actionMatch = actionRegex.exec(xmlContent)) !== null) {
      const [, attrs, rawContent] = actionMatch;
      const typeMatch = attrs.match(/type=["']([^"']*)["']/);
      const filePathMatch = attrs.match(/filePath=["']([^"']*)["']/);

      const type = typeMatch ? typeMatch[1] : '';
      const filePath = filePathMatch ? filePathMatch[1] : '';
      const decodedContent = decodeHtmlEntities(rawContent.trim());

      if (type === 'file') {
        steps.push({
          id: stepId++,
          title: `Create ${filePath || 'file'}`,
          description: '',
          type: StepType.CreateFile,
          status: 'pending',
          code: decodedContent,
          path: filePath
        });
      } else if (type === 'shell') {
        steps.push({
          id: stepId++,
          title: 'Run command',
          description: '',
          type: StepType.RunScript,
          status: 'pending',
          code: decodedContent
        });
      }
    }
  }

  return steps;
}