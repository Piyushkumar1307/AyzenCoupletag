// Ayzen Letters | ESP32-C3 | SSD1306 128x64 | NimBLE-Arduino 2.x
#include <Wire.h>
#include <U8g2lib.h>
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <esp_system.h>
#include <qrcode.h>
#define SERVICE_UUID "7b8a0001-6a21-4d5f-9e11-123456789001"
#define CHARACTERISTIC_UUID "7b8a0002-6a21-4d5f-9e11-123456789001"
U8G2_SSD1306_128X64_NONAME_F_HW_I2C d(U8G2_R0,U8X8_PIN_NONE);
Preferences prefs;
struct Packet {char raw[512];};
QueueHandle_t inbox;
volatile uint32_t code=0;
volatile bool online=false, unlocked=false;
String me="Me",love="You",msg="Waiting for your first letter",letter="",theme="Stars",cache="";
String localTime="--:--",remoteTime="--:--";
String kind="letter";
int days=-1,leftDays=-1;
uint32_t startPage=0,updated=0;
bool oled=false, fresh=false;
class LinkEvents:public NimBLEServerCallbacks{
 void onConnect(NimBLEServer*,NimBLEConnInfo&) override{
  unlocked=false;code=100000+esp_random()%900000;online=true;
  Serial.println("BLE connected");
 }
 void onDisconnect(NimBLEServer*,NimBLEConnInfo&,int) override{
  online=false;unlocked=false;code=0;NimBLEDevice::getAdvertising()->start();
 }
};
class MailEvents:public NimBLECharacteristicCallbacks{
 std::string buf;
 bool collecting=false;
 const char* reply="WAIT";
 void onRead(NimBLECharacteristic* c,NimBLEConnInfo&) override{c->setValue(reply);}
 void onWrite(NimBLECharacteristic* c,NimBLEConnInfo&) override{
  std::string chunk=c->getValue();
  for(char ch:chunk){
   if(ch==2){buf.clear();collecting=true;reply="WAIT";continue;}
   if(!collecting)continue;
   if(ch!='\n'){if(buf.size()<510)buf+=ch;else collecting=false;continue;}
   collecting=false;
   JsonDocument j;
   if(deserializeJson(j,buf)||!online||String(j["pin"]|"")!=String(code)){
    reply="Check OLED code";continue;
   }
   j.remove("pin");
   Packet p={};
   if(measureJson(j)>=sizeof(p.raw)){reply="Too long";continue;}
   serializeJson(j,p.raw,sizeof(p.raw));
   xQueueOverwrite(inbox,&p);unlocked=true;reply="OK";
  }
 }
};
void setupBLE(){
 NimBLEDevice::init("Ayzen-InfoTag");
 auto server=NimBLEDevice::createServer();
 server->setCallbacks(new LinkEvents());
 auto svc=server->createService(SERVICE_UUID);
 auto c=svc->createCharacteristic(CHARACTERISTIC_UUID,NIMBLE_PROPERTY::READ|NIMBLE_PROPERTY::WRITE);
 c->setCallbacks(new MailEvents());svc->start();
 auto adv=NimBLEDevice::getAdvertising();
 adv->addServiceUUID(SERVICE_UUID);
 NimBLEAdvertisementData scan;scan.setName("Ayzen-InfoTag");
 adv->enableScanResponse(true);adv->setScanResponseData(scan);
 Serial.println(adv->start()?"BLE Advertising: SUCCESS":"BLE Advertising: FAILED");
}
void applyLetter(const char* raw,bool live){
 JsonDocument j;if(deserializeJson(j,raw))return;
 if(j["wipe"]|false){
  prefs.clear();cache="";me="Me";love="You";msg="Mailbox cleared";letter="";
  kind="letter";theme="Stars";days=leftDays=-1;fresh=false;startPage=millis();return;
 }
 String next=j["id"]|"";
 if(next!=letter){startPage=millis();letter=next;}
 me=j["me"]|"Me";love=j["love"]|"You";msg=j["msg"]|"";
 kind=j["kind"]|"letter";
 theme=j["fx"]|"Stars";days=j["days"]|-1;leftDays=j["left"]|-1;
 if(live){
  localTime=j["t"]|"--:--";remoteTime=j["u"]|"--:--";updated=millis();fresh=true;
  j.remove("t");j.remove("u");
  String saved;serializeJson(j,saved);
  if(saved!=cache){if(prefs.putString("letter",saved))cache=saved;else Serial.println("Storage error");}
 }
}
void center(int y,String s){d.drawStr((128-d.getStrWidth(s.c_str()))/2,y,s.c_str());}
void heart(int x,int y,int r){
 d.drawDisc(x-r,y,r);d.drawDisc(x+r,y,r);
 d.drawTriangle(x-2*r,y,x+2*r,y,x,y+2*r+1);
}
void sparkle(uint32_t t){
 if(theme=="Quiet")return;
 for(int i=0;i<10;i++){
  int x=(i*37+5)%126,y=64-int((i*19+t/110)%70);
  if(x>13&&x<114)continue;
  if(theme=="Hearts")heart(x,y,1);
  else {d.drawPixel(x,y);if((t/400+i)%4==0){d.drawHLine(x-2,y,5);d.drawVLine(x,y-2,5);}}
 }
}
void envelope(uint32_t t){
 int x=t<650?-50+int(t)*92/650:42;
 d.drawFrame(x,26,44,26);
 d.drawLine(x,26,x+22,40);d.drawLine(x+43,26,x+22,40);
 if(t>650){
  int rise=min(16,int((t-650)/30));
  d.drawLine(x,26,x+22,26-rise);d.drawLine(x+43,26,x+22,26-rise);
  if(t>1100)heart(64,22-int((t-1100)/75),3+(t/200)%2);
 }
 center(63,"AYZEN LETTERS");
}
void face(int x,int y,bool kiss){
 d.drawCircle(x,y,11);
 for(int i=-1;i<=1;i+=2){
  d.drawLine(x+i*4-2,y-1,x+i*4,y-3);
  d.drawLine(x+i*4,y-3,x+i*4+2,y-1);
 }
 if(kiss){
  d.drawLine(x+2,y+2,x+5,y+3);d.drawLine(x+5,y+3,x+2,y+5);
 }else{
  d.drawHLine(x-2,y+4,5);d.drawPixel(x-3,y+3);d.drawPixel(x+3,y+3);
 }
}
void gesture(uint32_t t){
 bool hug=kind=="hug";
 sparkle(t);
 center(10,(hug?String("HUG FROM "):String("KISS FROM "))+love);
 if(hug){
  int gap=30-min(19,int(t/38));
  face(64-gap,34,false);face(64+gap,34,false);
  if(t>730){
   d.drawLine(44,41,69,49);d.drawLine(84,41,59,49);
   d.drawDisc(69,49,2);d.drawDisc(59,49,2);
   heart(64,18,2+(t/190)%2);
  }
 }else{
  face(34,34,true);face(94,34,false);
  int step=int(t%950)*32/950;
  heart(48+step,36-min(step,32-step),2+step/14);
 }
 center(62,hug?"A big squeeze!":"Mwah!");
}
void drawPairQR(esp_qrcode_handle_t qr){
 int size=esp_qrcode_get_size(qr);
 // Version 1 is 21 modules. Two pixels per module leave a white quiet zone.
 int scale=64/(size+8);
 if(!scale)return;
 int start=(64-size*scale)/2;
 d.drawBox(0,0,64,64);
 d.setDrawColor(0);
 for(int y=0;y<size;y++)for(int x=0;x<size;x++){
  if(esp_qrcode_get_module(qr,x,y))d.drawBox(start+x*scale,start+y*scale,scale,scale);
 }
 d.setDrawColor(1);
}
void render(){
 static uint32_t shownPin=0;
 uint32_t pairingPin=online&&!unlocked?code:0;
 if(pairingPin&&shownPin==pairingPin)return;
 shownPin=pairingPin;
 uint32_t now=millis(),elapsed=now-startPage;
 d.clearBuffer();d.setFont(u8g2_font_5x8_tr);
 if(pairingPin){
  char payload[16];
  snprintf(payload,sizeof(payload),"AYZEN:%06u",unsigned(pairingPin));
  esp_qrcode_config_t cfg={drawPairQR,2,ESP_QRCODE_ECC_MED};
  if(esp_qrcode_generate(&cfg,payload)==ESP_OK){
   d.drawStr(78,14,"SCAN QR");
   d.drawStr(71,30,"OR TYPE PIN");
   d.setFont(u8g2_font_9x15B_tr);
   d.drawStr(70,51,payload+6);
  }else{
   center(15,"ENTER ON WEBSITE");
   d.setFont(u8g2_font_ncenB14_tr);center(45,payload+6);
  }
 }else if(elapsed<1900&&theme!="Quiet"){
  if(kind=="hug"||kind=="kiss")gesture(elapsed);
  else {sparkle(elapsed);envelope(elapsed);}
 }
 else{
  uint32_t t=(elapsed-(theme=="Quiet"?0:1900))%24000;
  if(t<12000){
   center(9,love+"  >  "+me);d.drawHLine(3,12,122);
   int count=theme=="Quiet"?96:min(96,int(t/33)+1);
   for(int i=0;i<4;i++){
    int a=i*24;if(a>=count||a>=(int)msg.length())break;
    d.drawStr(4,25+12*i,msg.substring(a,min(a+24,count)).c_str());
   }
  }else if(t<18000){
   sparkle(t);center(9,me+" + "+love);
   if(theme!="Quiet")heart(64,21,4+(t/230)%2);
   center(43,days<0?String("Always yours"):String(days)+" days together");
   center(56,leftDays<0?String("Across the miles"):leftDays==0?String("Together today!"):String(leftDays)+" days to meet");
  }else{
   if(now-updated>75000)fresh=false;
   center(10,online?"OUR TWO CLOCKS":"OFFLINE / SAVED NOTE");
   d.drawVLine(64,16,33);center(61,fresh&&online?"AYZEN LETTERS":"Sync for live time");
   d.drawStr(4,26,me.c_str());d.drawStr(69,26,love.c_str());
   d.setFont(u8g2_font_6x12_tr);
   d.drawStr(11,44,fresh&&online?localTime.c_str():"--:--");
   d.drawStr(77,44,fresh&&online?remoteTime.c_str():"--:--");
  }
 }
 d.sendBuffer();
}
bool tryOLED(uint8_t sda,uint8_t scl){
 if(!Wire.begin(sda,scl))return false;
 for(uint8_t address=0x3C;address<=0x3D;address++){
  Wire.beginTransmission(address);
  if(Wire.endTransmission()!=0)continue;
  // U8g2 takes clock first, whereas Wire takes data first.
  u8x8_SetPin_HW_I2C(d.getU8x8(),U8X8_PIN_NONE,scl,sda);
  d.setI2CAddress(address<<1);
  d.begin();
  d.setContrast(96);
  Serial.printf("OLED found on SDA %u / SCL %u at 0x%02X\n",sda,scl,address);
  return true;
 }
 // ESP32 Wire must release the current pins before trying another pair.
 Wire.end();
 return false;
}
void setup(){
 Serial.begin(115200);inbox=xQueueCreate(1,sizeof(Packet));
 prefs.begin("letters",false);cache=prefs.getString("letter","");
 if(cache.length())applyLetter(cache.c_str(),false);
 oled=tryOLED(6,7)||tryOLED(4,5);
 if(!oled)Serial.println("OLED missing on SDA/SCL 6/7 and 4/5. Pairing requires display.");
 setupBLE();startPage=millis();
}
void loop(){
 Packet p;if(xQueueReceive(inbox,&p,0)==pdTRUE)applyLetter(p.raw,true);
 if(oled)render();
 delay(40);
}
