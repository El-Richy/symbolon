import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { Markdown } from './Markdown';

test('una imagen remota queda como enlace y no se carga', () => {
  render(<Markdown text="![gráfico](https://fuga.test/a.png?dato=1)" />);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'gráfico' })).toHaveAttribute('rel', 'noopener noreferrer');
});

test('no ejecuta HTML ni enlaces con código', () => {
  const { container } = render(
    <Markdown
      text={'<script>window.x=1</script><img src=x onerror=alert(1)>\n\n[clic](javascript:alert(1))'}
    />,
  );
  expect(container.querySelector('script, img')).toBeNull();
  expect(container.querySelector('a')?.getAttribute('href') ?? '').not.toContain('javascript');
});

test('dibuja tablas', () => {
  render(<Markdown text={'| a | b |\n| - | - |\n| 1 | 2 |'} />);
  expect(screen.getByRole('table')).toBeInTheDocument();
});
