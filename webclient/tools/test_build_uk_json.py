import unittest
from build_uk_json import check_placeholders, flatten, seed_from_map


class FlattenTest(unittest.TestCase):
    def test_flatten_nested_locale(self):
        data = {'a': {'b': 'x', 'c': ['y', 'z']}, 'n': 5, 'z': None}
        self.assertEqual(flatten(data), {'a.b': 'x', 'a.c.0': 'y', 'a.c.1': 'z'})


class SeedTest(unittest.TestCase):
    RU = {'apac.GOT_IT': 'Понятно', 'x.greet': 'Привет, {{name}}', 'x.skip': 'Пропустить'}

    def test_seed_picks_uk_from_map_by_ru_text(self):
        m = {
            'S/ID1@0': {'ru': 'Понятно', 'en': 'Got it', 'uk': 'Зрозуміло', 'status': 'mapped'},
            'S/ID2@0': {'ru': 'Пропустить', 'en': 'Skip', 'uk': 'Пропустити', 'status': 'translated'},
            'S/ID3@0': {'ru': 'Пусто', 'en': '', 'uk': '', 'status': 'empty'},
        }
        self.assertEqual(seed_from_map(self.RU, m), {'apac.GOT_IT': 'Зрозуміло', 'x.skip': 'Пропустити'})

    def test_entries_whose_placeholders_differ_are_rejected(self):
        m = {'S/ID9@0': {'ru': 'Привет, {{name}}', 'en': 'Hi, {{name}}', 'uk': 'Привіт', 'status': 'mapped'}}
        self.assertEqual(seed_from_map(self.RU, m), {})


class PlaceholderTest(unittest.TestCase):
    def test_check_placeholders(self):
        self.assertTrue(check_placeholders('Hi {{name}} <b>x</b>', 'Привіт <b>x</b> {{name}}'))
        self.assertFalse(check_placeholders('Hi {{name}}', 'Привіт'))
        self.assertFalse(check_placeholders('%s файлів', '%d файлів'))

    def test_dollar_brace_placeholders_are_checked(self):
        self.assertTrue(check_placeholders('Ви додали ${userName}', 'Ви додали ${userName}'))
        self.assertFalse(check_placeholders('Ви додали ${userName}', 'Ви додали ${name}'))
        self.assertFalse(check_placeholders('Ви додали ${userName}', 'Ви додали'))


if __name__ == '__main__':
    unittest.main()
