---
title: "How I Learned to Stop Worrying and Love the Data Center"
tags: ["Node.js"]
description: "How I Learned to Stop Worrying and Love the Data Center"
category:
date: 2026-12-02
cover_image: "./how-i-learned-to-stop-worrying-and-love-the-data-center.png"
---

One of my favorite Stanley Kubrick films was *Dr. Strangelove, or How I Learned to Stop Worrying and Love the Bomb*. If you have not seen it, it is one of the great satirical films ever made. I probably first watched this movie when I was way to young to watch. One of the scenes that gave me nightmares as a kid was when Slim Pickens, playing Major T.J. "King" Kong, tries to remove a stuck atom bomb from the bomb bay of his B-52, and winds up riding the bomb down to the surface before it explodes.

![Riding the bomb](./riding-the-bomb.jpg)

This movie has some relevance to today because of the fear that many have of AI, and the comparisons to the creation of nuclear weapons. Much of the fear has been stoked by the creators and CEOs of today's frontier labs. At the same time that many in tech having been scaring us half to death with visions of SkyNet, they have also been lobbying to build more Data Centers.

## The Politics of Data Centers

One of the things that became clear in the last election of 2026 is that Data Centers are not popular. There were voting initiatives in 41 different locals to either ban or curtail the construction of new Data Centers, and 40 passed. Politicians and both sides of the aisle openly spoke out against new Data Centers.

I decided to take a look at the pros and cons of Data Centers as well as the building out of infrastructure for AI.

## Why do we have Data Centers in the first place?

I have been working in tech since the end of the dotcom boom, so I have been able to see the evolution of Data Centers and computer hardware in that time. When I first started writing web applications we had an office in our building where we had our servers. They generally just looked like big PCs back then and either sat on someone's desk or on the floor. This was an office where our head of help desk and system administrator both worked. This was not an ideal situation. There were a number of problems with the way we set this up. For one thing, the servers tended to have fans and run load. Another problem was someone could be walking around the office and knock a cable loose and bring down thousands of users at the same time.

We very quickly realized that we needed to dedicate an entire room to our servers with a raised floor and independent air conditioning. After we made this change, it was an improvement, but still not ideal. We could still loose power, and all of users would be offline. In Florida it is not uncommon for a tropical storm or hurricane to move through the state, and you could loose power for days if not weeks. We did not have the means or resources as a small company to have that kind of backup power that could run for weeks.

This was also around the time that high speed internet became available to businesses. We eventually found a company with a dedicated building that acted as a Data Center, and moved to rack mounted servers. Even back then they would have multiple internet backbones come into a Data Center as backup in case one of the fiber optic lines were to be disconnected from the Internet.

Data Centers also have security, so people can not just walk off the street and have access to your hardware. You generally need some type of code or biometric security to get into a Data Center.

## So what is a Data Center

To some it up, a Data Center is a just a building with computer servers. In some cases there is additional infrastructure for cooling and power, but outside of that it is just a building with no windows. Compared to a factory is about as benign a structure that can be built. There are no toxins or chemicals that are leaking out into a stream or public park.

If you go inside a Data Center you will see rows upon rows of server racks. These server racks are generally the size of a refrigerator, and each one has individual racks where a server can be slid into the rack. You will also find power, cooling and networking cables either coming from the floor or the ceiling.

Data Centers usually have a temperature in the 60-70 degree fahrenheit range to help keep the servers cool. There are not many people that work in Data Centers as most of the tasks to operate Data Centers can either be done remotely or are automated. There are usually some people kept at the Data Center for maintenance and security.

## Who uses Data Centers

I think most people think that only big tech companies use Data Centers, but the truth about who uses Data Centers is that it is `you`. Any person that is connected digitally is using a Data Center. Even if you just use a mobile phone and you don't use AI, you are using a Data Center.

Everything you do on the internet involves using a server in a Data Center. Whether it is talking to your friends over Facebook or SnapChat, or even something as mundane as sending an email, this is coming through a Data Center. When you pay your bills with your online banking, this is also being done through a Data Center. Even animated movies like Toy Story require Data Centers to render the animation.

## What about Data Centers for AI

There has been a major build out of new Data Centers because of AI. To either run inference for AI models or to train AI models, you need a lot of computing power. A lot more than what has been traditionally used in the past.

Servers used to do the kind of compute needed for AI generally require special types of processors like GPUs, TPUs, NPUs and ASICs. These types of computers also use more power and cooling than traditional computers.

## Why does everyone fear Data Centers

There are many reasons that people fear Data Centers. Here are some of the reasons that seem to be on the top of the list.

* *Data Centers will cause my electricity bill to go up*
* *Data Centers use all of the drinking water*
* *Data Centers are running AI that will take my job or try to end humanity* 

Let me address these reasons one by one, and try to alleviate some of these fears.

## Do Data Centers use a lot of electricity?

Data Centers do use a lot of electricity, that is true. That does not mean that your utility bill will increase. As a matter of fact, the price per kilowatt hour of electricity has [generally decreased](https://arxiv.org/abs/2606.19777) where new Data Centers have been added. One of the reasons for this is that the companies that operate Data Centers have been adding power generation where local utilities are unable to meet their demands for power. Some Data Centers even have turbines that run off of natural gas to supplement the additional power that is needed. Some companies are also using reusable energy like solar panels to provide power offsets. In some cases they are putting power back into the grid.

## Do Data Centers use up all of the drinking water?

This is one of the more interesting myths about data centers is that they use up all of the drinking water. While it is true that a lot of Data Centers use water for cooling, those systems run in a closed loop. Some Data Centers use evaporators, but that water vapor or steam simply goes back into the atmosphere and returns to the environment as either rain or snow.

If you look at the water usage for large Data Centers, they typically use less water than a gold course. On average, they use [less water than restaurants](https://sosocad.com/en/datacenter/library/lbnl-us-dc-energy-report-2024).

## Will AI take my job or try to kill me?

Most of the science fiction stories involving AI over the last 60 years has generally put AI in a negative light. Another Stanley Kubrick film I love is 2001 a Space Odyssey. In that film the computer called the HAL 9000 does kill most of the crew. I think since that movie many have had an intense fear of AI. The CEOs running most of the big AI companies have also expressed similar concern.

![Hal 9000](./hal9000.jpg)

One of the things I have been doing lately is writing a lot AI Agent software, or using AI Agents to assist me in writing software. Agents if not properly sand boxed can go off the rails. On my development computer my agents have access to the shell of my computer, but with restrictions. I don't allow my agents to delete files as an example. Most AI Agents require permission from the user before accessing local resources on the user's computer.

Part of the responsibility of any company or organization developing AI is that they are legally liable for any defects or harm that would come from their products or services. That is a huge incentive to not build AI that would be harmful to anyone.

Automation taking someone's job is not new. This is something I have witnessed my entire career. I used to work at a company that outsourced the color trapping of their print publications to a company that was called a service bureau. They used to have graphic artists that would painstakingly cut colored acetate over different colors so that there would not be any gaps between the colors when printing. The first time I went to this company they had 20 people doing that job. When I came back 18 months later, they had just two people doing that job. The reason why was that a company called QuarkXPress&trade; had created software that did the color trapping automatically.

This was not the end of the world for graphic artists because software like Photoshop and Illustrator came out, and print companies needed people who could use those software applications. Whole new categories of jobs were created in this space. Now we also have web developers, designers and mobile designers.

## Are there actual downsides to all of the new Data Centers coming online?

There are downsides to all of the Data Centers coming online. The most obvious example I can find is the cost of computer components like memory and storage. The demand for these components because of the Data Center build out has caused the price of phones, tablets and PCs to skyrocket over the last year. Overall PC sales are down from last year. Nvidia GPU cards are also hard to come by and are more expensive.

## Can't we just run AI locally and not use Data Centers?

There is a lot of AI applications that can be run locally on your device without using a server in a Data Center. Running an AI model after it has been developed and trained is called inference. There is a lot of inference that can be run on a desktop, or even a phone. It is even possible to run some AI models on small devices like an ESP32.

While it is true that smaller models can be run locally, that is limited by the kind of processor you run and the amount of memory you have. A typical PC sold today comes with about 16 GBs of RAM. While you can run some AI models with that amount of RAM, some of the models today have trillions of parameters and require hundreds of gigabytes of RAM in order to just provide inference.

Training these models is a whole different story. To train large language models it takes months, and usually requires a large series of servers interconnected in order to be able provide the compute needed. You have to have a Data Center in order to train large models. 

## Conclusion

Almost all of the economic growth in the economy over the last couple of years has come from AI and the Data Center build out. Anthropic went public recently and is now valued at more that a trillion dollars. That is amazing growth for a company that is only five years old.

We could put a complete moratorium on the construction of new Data Centers and kill that growth, but that would most likely put the economy into a recession. Not only do the construction of new Data Centers provide jobs to construction workers and technicians who build these Data Centers, but it also provides jobs to the engineers and workers who use the information technology that is handled and processed in these Data Centers. 

Sensing the opposition to Data Centers, SpaceX has proposed building Data Centers in space. We are years away from that being a reality. In the mean time Data Centers need to be Earth bound.

If someone were to ask me if I would rather have a Data Center or High School behind my house, I would prefer to have the Data Center. They both make some noise, but I don't have to worry about the students leaving a Data Center and robbing me or egging my house once class is out.