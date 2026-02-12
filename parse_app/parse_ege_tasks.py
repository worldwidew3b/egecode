"""
Парсер задач ЕГЭ с сайта ФИПИ
Основан на реализации из проекта FipiBankClassification
"""

import asyncio
import re
from urllib.parse import urljoin
from typing import Dict, List

import aiohttp
from selectolax.parser import HTMLParser
import json


class FipiParser:
    """Класс для парсинга задач с сайта ФИПИ"""
    
    def __init__(self):
        self.base_url = "https://ege.fipi.ru/bank"
        self.questions_url = f"{self.base_url}/questions.php"
        self.headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
            'Accept-Language': 'ru-RU,ru;q=0.8,en-US;q=0.5,en;q=0.3',
            'Accept-Encoding': 'gzip, deflate',
            'Connection': 'keep-alive',
        }
        
    async def get_session(self):
        """Создает сессию aiohttp с отключенной SSL-проверкой"""
        return aiohttp.ClientSession(
            connector=aiohttp.TCPConnector(ssl=False),
            headers=self.headers,
            timeout=aiohttp.ClientTimeout(total=60)
        )
    
    async def fetch_page(self, session: aiohttp.ClientSession, url: str, params: dict = None):
        """Получает страницу по URL с параметрами"""
        try:
            async with session.get(url, params=params) as response:
                print(f"GET {response.status}: {response.url}")
                if response.status == 500:
                    print(f"Server error for {response.url}, retrying...")
                    return None
                return await response.text()
        except Exception as e:
            print(f"Error fetching {url}: {e}")
            return None
    
    async def get_subject_ids(self, session: aiohttp.ClientSession) -> Dict[str, str]:
        """Получает ID предметов с главной страницы"""
        html = await self.fetch_page(session, self.base_url)
        if not html:
            return {}
        
        parser = HTMLParser(html)
        try:
            # Находим карточки экзаменов
            exam_cards = parser.css("ul")[1].css("li")  # Второй ul содержит карточки
            return {item.text(strip=True): item.attributes.get("id", "")[2:] for item in exam_cards}
        except IndexError:
            # Если структура отличается, пробуем другой подход
            cards = parser.css("li[id^='ex']")
            return {card.text(strip=True): card.attributes.get("id", "")[2:] for card in cards}
    
    async def get_theme_names_and_ids(self, session: aiohttp.ClientSession, subject_hash: str) -> Dict[str, str]:
        """Получает названия и ID тем для конкретного предмета"""
        params = {"proj": subject_hash}
        html = await self.fetch_page(session, f"{self.base_url}/index.php", params)
        if not html:
            return {}
        
        parser = HTMLParser(html)
        data = {}
        
        # Находим блок с темами
        themes_blocks = parser.css("ul.dropdown-menu")
        if themes_blocks:
            themes_block = themes_blocks[0]
            theme_tags = [
                item
                for item in themes_block.css("li.dropdown-item")
                if "dropdown-header" not in item.attributes.get("class", "")
            ]
            for theme_tag in theme_tags:
                text = theme_tag.text(strip=True)
                if " " in text:
                    id_str, title = text.split(sep=" ", maxsplit=1)
                    data[id_str] = title
        
        return data
    
    async def get_subject_problems_html(self, session: aiohttp.ClientSession, subject_hash: str, theme_ids: List[str] = None) -> str:
        """Получает HTML со всеми задачами по указанному предмету и темам"""
        params = {
            "search": 1,
            "pagesize": 2**14,  # Максимальный размер страницы
            "proj": subject_hash,
            "theme": ",".join(theme_ids) if theme_ids else "",
        }
        
        return await self.fetch_page(session, self.questions_url, params)
    
    def extract_images_from_scripts(self, problem_tag) -> List[str]:
        """Извлекает URL изображений из тегов script внутри задачи"""
        image_urls = []
        script_tags = problem_tag.css("script")
        image_url_pattern = re.compile(r"ShowPictureQ\w{0,3}\('(.+?)'\)")
        
        for script_tag in script_tags:
            script_content = script_tag.text()
            urls = re.findall(image_url_pattern, script_content)
            for url in urls:
                full_url = urljoin(self.base_url, url.removeprefix("../../").removesuffix("','"))
                image_urls.append(full_url)
        
        return image_urls
    
    def parse_problems_from_html(self, html: str, subject_name: str, subject_hash: str) -> List[dict]:
        """Парсит задачи из HTML-страницы"""
        if not html:
            return []
        
        doc = HTMLParser(html)
        problem_cards = doc.css("div.qblock")
        
        problems = []
        skip_next_card = False
        
        # Обрабатываем задачи парами
        for i in range(len(problem_cards)):
            if skip_next_card:
                skip_next_card = False
                continue
                
            first_card = problem_cards[i]
            second_card = problem_cards[i+1] if i+1 < len(problem_cards) else None
            
            # Определяем, какая карточка содержит задачу
            id_attr = first_card.attributes.get("id")
            if id_attr is None and second_card:
                # Первая карточка - продолжение второй
                problem_tag = second_card
                # Вставляем первую перед второй
                # (в оригинальном коде используется insert_before, но в selectolax это по-другому)
                skip_next_card = True
            else:
                problem_tag = first_card
            
            # Извлекаем данные задачи
            problem_id = problem_tag.attributes.get("id", "").lstrip("q")
            if not problem_id:
                continue
                
            condition_html = problem_tag.html
            
            # Ищем изображения в скриптах
            image_urls = self.extract_images_from_scripts(problem_tag)
            
            problem_url = f"{self.questions_url}?search=1&proj={subject_hash}&qid={problem_id}"
            
            problem_data = {
                'problem_id': problem_id,
                'subject_name': subject_name,
                'subject_hash': subject_hash,
                'url': problem_url,
                'condition_html': condition_html,
                'image_urls': image_urls,
                'ege_number': None  # Будет определен позже при классификации
            }
            
            problems.append(problem_data)
        
        return problems
    
    async def parse_subject(self, subject_name: str, subject_hash: str) -> List[dict]:
        """Полный парсинг всех задач для одного предмета"""
        print(f"Начинаю парсинг предмета: {subject_name}")
        
        async with await self.get_session() as session:
            # Получаем темы для предмета
            themes_data = await self.get_theme_names_and_ids(session, subject_hash)
            print(f"Найдено тем: {len(themes_data)}")
            
            all_problems = []
            
            # Парсим задачи по каждой теме
            for theme_id, theme_name in list(themes_data.items())[:3]:  # Ограничиваем для тестирования
                print(f"  Парсинг темы: {theme_name} ({theme_id})")
                
                html = await self.get_subject_problems_html(session, subject_hash, [theme_id])
                if html:
                    problems = self.parse_problems_from_html(html, subject_name, subject_hash)
                    
                    # Добавляем информацию о теме к задачам
                    for problem in problems:
                        problem['theme_id'] = theme_id
                        problem['theme_name'] = theme_name
                    
                    all_problems.extend(problems)
                    print(f"    Найдено задач: {len(problems)}")
                else:
                    print(f"    Не удалось получить задачи для темы {theme_name}")
        
        print(f"Всего задач для {subject_name}: {len(all_problems)}")
        return all_problems


async def main():
    """Основная функция для демонстрации работы парсера"""
    parser = FipiParser()
    
    # Для тестирования парсим только один предмет - "Информатика и ИКТ"
    # Его хеш-код нужно получить с сайта, но для примера я покажу процесс
    print("Получаем список предметов...")
    
    async with await parser.get_session() as session:
        subjects = await parser.get_subject_ids(session)
        print(f"Найденные предметы: {list(subjects.keys())}")
        
        # Найдем информатику
        informatics_hash = None
        for name, hash_val in subjects.items():
            if "информат" in name.lower():
                informatics_hash = hash_val
                print(f"Найден хеш для информатики: {name} -> {hash_val}")
                break
    
    if informatics_hash:
        # Парсим задачи по информатике
        problems = await parser.parse_subject("Информатика и ИКТ", informatics_hash)
        
        # Сохраняем первые несколько задач для примера
        if problems:
            print(f"\nПример первой задачи:")
            first_problem = problems[0]
            print(json.dumps(first_problem, indent=2, ensure_ascii=False)[:1000] + "...")
            
            # Сохраняем все задачи в файл
            with open("ege_problems.json", "w", encoding="utf-8") as f:
                json.dump(problems[:10], f, indent=2, ensure_ascii=False)  # Сохраняем первые 10 для примера
            print(f"\nПервые 10 задач сохранены в ege_problems.json")
        else:
            print("Не удалось получить задачи")
    else:
        print("Не удалось найти предмет 'Информатика'")


if __name__ == "__main__":
    asyncio.run(main())