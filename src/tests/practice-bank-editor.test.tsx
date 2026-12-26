import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PracticeBankEditor } from '../components/vocabulary/PracticeBankEditor';
import type { VocabularyPracticeItem } from '../types/domain';

const practice: VocabularyPracticeItem = {
  id: 'custom-practice:runlate:1',
  vocabularyId: 'custom:runlate',
  vietnamese: 'Tôi có thể đến trễ.',
  canonicalAnswer: 'I might run late.',
  acceptedAnswers: ['I might run late.'],
  naturalAlternatives: [],
  targetExpressions: ['run late'],
  grammarFocus: [],
  context: 'Daily life',
  level: 'A2',
  custom: true,
};

describe('practice bank editor', () => {
  it('edits an exercise and validates it through the vocabulary evaluator', () => {
    const onSave = vi.fn();
    render(
      <PracticeBankEditor
        vocabularyId="custom:runlate"
        term="run late"
        rows={[{ item: practice, disabled: false, local: true }]}
        onSave={onSave}
        onDelete={vi.fn()}
        onToggleDisabled={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText('Tôi có thể đến trễ.'));
    fireEvent.click(screen.getByRole('button', { name: /Edit/ }));
    fireEvent.change(screen.getByLabelText('Vietnamese prompt'), {
      target: { value: 'Hôm nay tôi có thể đến trễ.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu câu luyện' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: practice.id,
        vietnamese: 'Hôm nay tôi có thể đến trễ.',
        edited: true,
      }),
    );
  });

  it('exposes disable and delete controls for a local generated exercise', () => {
    const onDelete = vi.fn();
    const onToggleDisabled = vi.fn();
    render(
      <PracticeBankEditor
        vocabularyId="custom:runlate"
        term="run late"
        rows={[{ item: practice, disabled: false, local: true }]}
        onSave={vi.fn()}
        onDelete={onDelete}
        onToggleDisabled={onToggleDisabled}
      />,
    );
    fireEvent.click(screen.getByText('Tôi có thể đến trễ.'));
    fireEvent.click(screen.getByRole('button', { name: /Disable/ }));
    fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
    expect(onToggleDisabled).toHaveBeenCalledWith(practice.id);
    expect(onDelete).toHaveBeenCalledWith(practice);
  });

  it('renders each item’s own accepted sentence alternatives and hides empty legacy sections', () => {
    const first = {
      ...practice,
      id: 'practice-first',
      vietnamese: 'Câu luyện một.',
      canonicalAnswer: 'Could you clarify how the item differed from the description?',
      acceptedAnswers: [
        'Could you clarify how the item differed from the description?',
        'Could you clarify which aspects do not match the description?',
        'Could you explain what was different from the description?',
      ],
    };
    const second = {
      ...practice,
      id: 'practice-second',
      vietnamese: 'Câu luyện hai.',
      canonicalAnswer: 'I feel shy when speaking in public.',
      acceptedAnswers: ['I feel shy when speaking in public.', 'I feel self-conscious in public.'],
    };
    const legacy = { ...practice, id: 'practice-legacy', vietnamese: 'Câu cũ.', acceptedAnswers: [] };
    render(
      <PracticeBankEditor
        vocabularyId="custom:runlate"
        term="run late"
        rows={[first, second, legacy].map((item) => ({ item, disabled: false, local: false }))}
        onSave={vi.fn()}
        onDelete={vi.fn()}
        onToggleDisabled={vi.fn()}
      />,
    );

    const firstItem = screen.getByText('Câu luyện một.').closest('details')!;
    fireEvent.click(screen.getByText('Câu luyện một.'));
    fireEvent.click(within(firstItem).getByText('Accepted sentence answers · Các câu trả lời được chấp nhận'));
    expect(within(firstItem).getByText('Could you clarify which aspects do not match the description?')).toBeInTheDocument();
    expect(within(firstItem).getByText('Could you explain what was different from the description?')).toBeInTheDocument();
    expect(within(firstItem).queryByText('I feel self-conscious in public.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('Câu luyện một.'));
    const secondItem = screen.getByText('Câu luyện hai.').closest('details')!;
    fireEvent.click(screen.getByText('Câu luyện hai.'));
    fireEvent.click(within(secondItem).getByText('Accepted sentence answers · Các câu trả lời được chấp nhận'));
    expect(within(secondItem).getByText('I feel self-conscious in public.')).toBeInTheDocument();
    expect(within(secondItem).queryByText('Could you clarify which aspects do not match the description?')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Câu luyện hai.'));
    const legacyItem = screen.getByText('Câu cũ.').closest('details')!;
    fireEvent.click(screen.getByText('Câu cũ.'));
    expect(within(legacyItem).queryByText('Accepted sentence answers · Các câu trả lời được chấp nhận')).not.toBeInTheDocument();
  });
});
