import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVerificationQuestions,
  evaluateVerificationAnswers,
} from '../server/services/verificationService.js';

describe('Private Ownership Verification Engine', () => {
  const sealedFinderVault = JSON.stringify({
    contents: 'Student transit card, gym pass, and 350 rupees in notes',
    identifyingMark: 'Small blue mountain sticker inside the right flap',
    secretDetail: 'Initials LR embossed behind the coin pocket',
  });

  it('generates targeted questions without leaking private finder secrets in the prompt text', () => {
    const questions = buildVerificationQuestions({
      category: 'Wallet',
      brand: 'Bellroy',
      color: 'Black',
      distinguishing_features: 'Stitched leather edge',
      private_details: sealedFinderVault,
    });

    assert.ok(questions.length >= 2 && questions.length <= 4);
    for (const q of questions) {
      assert.ok(!q.question.toLowerCase().includes('350'), 'Must not leak private cash amount');
      assert.ok(!q.question.toLowerCase().includes('mountain sticker'), 'Must not leak private sticker detail');
      assert.ok(!q.question.toLowerCase().includes('lr'), 'Must not leak private initials');
    }
  });

  it('verifies ownership when answers accurately match the sealed vault', () => {
    const questions = buildVerificationQuestions({
      category: 'Wallet',
      brand: 'Bellroy',
      color: 'Black',
      distinguishing_features: 'Stitched leather edge',
      private_details: sealedFinderVault,
    });

    const answers = questions.map((q) => ({
      questionId: q.id,
      answer: 'Student transit card, gym pass, 350 rupees, blue mountain sticker inside flap, initials LR behind coin pocket',
    }));

    const result = evaluateVerificationAnswers(questions, answers);
    assert.equal(result.outcome, 'verified');
    assert.ok(result.confidence >= 60, `Expected high confidence, got ${result.confidence}`);
  });

  it('rejects or escalates ownership when answers are unrelated guesses', () => {
    const questions = buildVerificationQuestions({
      category: 'Wallet',
      brand: 'Bellroy',
      color: 'Black',
      distinguishing_features: 'Stitched leather edge',
      private_details: sealedFinderVault,
    });

    const wrongAnswers = questions.map((q) => ({
      questionId: q.id,
      answer: 'Not sure maybe nothing inside just empty red plastic',
    }));

    const result = evaluateVerificationAnswers(questions, wrongAnswers);
    assert.notEqual(result.outcome, 'verified');
    assert.ok(result.confidence < 60, `Expected low confidence, got ${result.confidence}`);
  });
});
